mod domain;

use axum::{
    extract::{Path, State},
    http::{header, StatusCode, Uri},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use chrono::{DateTime, Utc};
use domain::{
    calculate_duration_minutes, compute_volunteer_workloads, is_valid_phone, normalize_phone,
    Activity, AttendanceRecord, AttendanceStatus, AuditEntry, CheckInMethod, Registration,
    Volunteer, VolunteerWorkloadSummary, OVERTIME_ANOMALY_MINUTES,
};
use rust_embed::Embed;
use serde::{Deserialize, Serialize};
use sqlx::{any::AnyPoolOptions, AnyPool, Row};
use tower_http::cors::CorsLayer;
use uuid::Uuid;

/// Embed the Vite 8 (Rolldown) production `dist/` directory directly into the Rust binary.
/// Zero Nginx and zero Node.js runtime needed in production!
#[derive(Embed)]
#[folder = "../dist"]
struct FrontendAssets;

#[derive(Clone)]
struct AppContext {
    pool: AnyPool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateActivityPayload {
    title: String,
    category: String,
    location: String,
    description: Option<String>,
    start_time: DateTime<Utc>,
    end_time: DateTime<Utc>,
    capacity: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RegisterPayload {
    activity_id: String,
    name: String,
    phone: String,
    community_group: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckInOutPayload {
    activity_id: String,
    volunteer_id: String,
    check_in_code: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BackfillPayload {
    adjusted_check_out_at: DateTime<Utc>,
    operator: String,
    reason: String,
    note: Option<String>,
}

#[derive(Serialize)]
struct ApiError {
    error: String,
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
    runtime: &'static str,
}

fn err_resp(status: StatusCode, msg: impl Into<String>) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: msg.into() }))
}

fn parse_dt(raw: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(raw)
        .map(|d| d.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

fn parse_status(raw: &str) -> AttendanceStatus {
    match raw {
        "completed" => AttendanceStatus::Completed,
        "missing_checkout" => AttendanceStatus::MissingCheckout,
        "overtime_anomaly" => AttendanceStatus::OvertimeAnomaly,
        "backfilled" => AttendanceStatus::Backfilled,
        _ => AttendanceStatus::CheckedIn,
    }
}

fn status_to_str(status: &AttendanceStatus) -> &'static str {
    match status {
        AttendanceStatus::CheckedIn => "checked_in",
        AttendanceStatus::Completed => "completed",
        AttendanceStatus::MissingCheckout => "missing_checkout",
        AttendanceStatus::OvertimeAnomaly => "overtime_anomaly",
        AttendanceStatus::Backfilled => "backfilled",
    }
}

fn parse_method(raw: &str) -> CheckInMethod {
    match raw {
        "qr_self" => CheckInMethod::QrSelf,
        "admin_proxy" => CheckInMethod::AdminProxy,
        "backfill" => CheckInMethod::Backfill,
        _ => CheckInMethod::CodeSelf,
    }
}

async fn init_schema(pool: &AnyPool) -> Result<(), sqlx::Error> {
    let sql = include_str!("../migrations/001_init.sql");
    for stmt in sql.split(';') {
        let trimmed = stmt.trim();
        if !trimmed.is_empty() && !trimmed.starts_with("--") {
            sqlx::query(trimmed).execute(pool).await?;
        }
    }
    Ok(())
}

async fn load_volunteers(pool: &AnyPool) -> Result<Vec<Volunteer>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, code, name, phone, community_group, created_at FROM volunteers ORDER BY code ASC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| Volunteer {
            id: r.get("id"),
            code: r.get("code"),
            name: r.get("name"),
            phone: r.get("phone"),
            community_group: r.get("community_group"),
            created_at: parse_dt(&r.get::<String, _>("created_at")),
        })
        .collect())
}

async fn load_activities(pool: &AnyPool) -> Result<Vec<Activity>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, title, category, location, description, start_time, end_time, capacity, check_in_code, code_updated_at, created_at FROM activities ORDER BY created_at DESC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| Activity {
            id: r.get("id"),
            title: r.get("title"),
            category: r.get("category"),
            location: r.get("location"),
            description: r.get("description"),
            start_time: parse_dt(&r.get::<String, _>("start_time")),
            end_time: parse_dt(&r.get::<String, _>("end_time")),
            capacity: r.get::<i64, _>("capacity").max(0) as usize,
            check_in_code: r.get("check_in_code"),
            code_updated_at: parse_dt(&r.get::<String, _>("code_updated_at")),
            created_at: parse_dt(&r.get::<String, _>("created_at")),
        })
        .collect())
}

async fn load_attendance(pool: &AnyPool) -> Result<Vec<AttendanceRecord>, sqlx::Error> {
    let rows = sqlx::query(
        "SELECT id, activity_id, volunteer_id, check_in_at, check_out_at, effective_minutes, status, method, audit_json FROM attendance_records ORDER BY check_in_at DESC",
    )
    .fetch_all(pool)
    .await?;

    Ok(rows
        .into_iter()
        .map(|r| {
            let check_out_raw: Option<String> = r.get("check_out_at");
            let audit_raw: Option<String> = r.get("audit_json");
            AttendanceRecord {
                id: r.get("id"),
                activity_id: r.get("activity_id"),
                volunteer_id: r.get("volunteer_id"),
                check_in_at: parse_dt(&r.get::<String, _>("check_in_at")),
                check_out_at: check_out_raw.as_deref().map(parse_dt),
                effective_minutes: r.get("effective_minutes"),
                status: parse_status(&r.get::<String, _>("status")),
                method: parse_method(&r.get::<String, _>("method")),
                audit: audit_raw
                    .as_deref()
                    .and_then(|s| serde_json::from_str::<AuditEntry>(s).ok()),
            }
        })
        .collect())
}

async fn health() -> Json<HealthResponse> {
    Json(HealthResponse {
        status: "ok",
        runtime: "rust-axum-single-binary",
    })
}

async fn list_activities(
    State(ctx): State<AppContext>,
) -> Result<Json<Vec<Activity>>, (StatusCode, Json<ApiError>)> {
    load_activities(&ctx.pool)
        .await
        .map(Json)
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

async fn create_activity(
    State(ctx): State<AppContext>,
    Json(payload): Json<CreateActivityPayload>,
) -> Result<Json<Activity>, (StatusCode, Json<ApiError>)> {
    if payload.title.trim().is_empty() || payload.location.trim().is_empty() {
        return Err(err_resp(StatusCode::BAD_REQUEST, "请填写活动名称与服务地点"));
    }
    if payload.end_time <= payload.start_time {
        return Err(err_resp(
            StatusCode::BAD_REQUEST,
            "活动结束时间必须晚于开始时间",
        ));
    }

    let now = Utc::now();
    let code = format!("{:06}", (Uuid::new_v4().as_u128() % 900_000) + 100_000);
    let activity = Activity {
        id: format!("act-{}", Uuid::new_v4()),
        title: payload.title.trim().to_string(),
        category: payload.category,
        location: payload.location.trim().to_string(),
        description: payload
            .description
            .unwrap_or_else(|| "社区常态化志愿服务活动".to_string()),
        start_time: payload.start_time,
        end_time: payload.end_time,
        capacity: payload.capacity.max(1) as usize,
        check_in_code: code,
        code_updated_at: now,
        created_at: now,
    };

    sqlx::query(
        "INSERT INTO activities (id, title, category, location, description, start_time, end_time, capacity, check_in_code, code_updated_at, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
    )
    .bind(&activity.id)
    .bind(&activity.title)
    .bind(&activity.category)
    .bind(&activity.location)
    .bind(&activity.description)
    .bind(activity.start_time.to_rfc3339())
    .bind(activity.end_time.to_rfc3339())
    .bind(activity.capacity as i64)
    .bind(&activity.check_in_code)
    .bind(activity.code_updated_at.to_rfc3339())
    .bind(activity.created_at.to_rfc3339())
    .execute(&ctx.pool)
    .await
    .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(activity))
}

async fn register_volunteer(
    State(ctx): State<AppContext>,
    Json(payload): Json<RegisterPayload>,
) -> Result<Json<Volunteer>, (StatusCode, Json<ApiError>)> {
    if payload.name.trim().is_empty() || !is_valid_phone(&payload.phone) {
        return Err(err_resp(
            StatusCode::BAD_REQUEST,
            "请提供有效姓名与 11 位手机号",
        ));
    }

    let phone = normalize_phone(&payload.phone);
    let existing = load_volunteers(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let volunteer = if let Some(found) = existing.iter().find(|v| v.phone == phone) {
        found.clone()
    } else {
        let created = Volunteer {
            id: format!("vol-{}", Uuid::new_v4()),
            code: format!("V-{:03}", existing.len() + 1),
            name: payload.name.trim().to_string(),
            phone: phone.clone(),
            community_group: payload
                .community_group
                .unwrap_or_else(|| "社区热心居民".to_string()),
            created_at: Utc::now(),
        };
        sqlx::query(
            "INSERT INTO volunteers (id, code, name, phone, community_group, created_at) VALUES ($1, $2, $3, $4, $5, $6)",
        )
        .bind(&created.id)
        .bind(&created.code)
        .bind(&created.name)
        .bind(&created.phone)
        .bind(&created.community_group)
        .bind(created.created_at.to_rfc3339())
        .execute(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        created
    };

    let reg = Registration {
        id: format!("reg-{}", Uuid::new_v4()),
        activity_id: payload.activity_id,
        volunteer_id: volunteer.id.clone(),
        channel: "online".to_string(),
        status: "registered".to_string(),
        registered_at: Utc::now(),
    };

    sqlx::query(
        "INSERT INTO registrations (id, activity_id, volunteer_id, channel, status, registered_at) VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(&reg.id)
    .bind(&reg.activity_id)
    .bind(&reg.volunteer_id)
    .bind(&reg.channel)
    .bind(&reg.status)
    .bind(reg.registered_at.to_rfc3339())
    .execute(&ctx.pool)
    .await
    .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(volunteer))
}

async fn check_in_or_out(
    State(ctx): State<AppContext>,
    Json(payload): Json<CheckInOutPayload>,
) -> Result<Json<AttendanceRecord>, (StatusCode, Json<ApiError>)> {
    let activities = load_activities(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let Some(activity) = activities.into_iter().find(|a| a.id == payload.activity_id) else {
        return Err(err_resp(StatusCode::NOT_FOUND, "未找到对应活动"));
    };
    if activity.check_in_code != payload.check_in_code.trim() {
        return Err(err_resp(
            StatusCode::BAD_REQUEST,
            "活动签到码不正确或已刷新失效",
        ));
    }

    let records = load_attendance(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let now = Utc::now();
    if let Some(mut open) = records.into_iter().find(|r| {
        r.activity_id == payload.activity_id
            && r.volunteer_id == payload.volunteer_id
            && r.check_out_at.is_none()
            && r.status == AttendanceStatus::CheckedIn
    }) {
        let minutes = calculate_duration_minutes(open.check_in_at, now)
            .map_err(|e| err_resp(StatusCode::BAD_REQUEST, e))?;
        open.check_out_at = Some(now);
        if minutes > OVERTIME_ANOMALY_MINUTES {
            open.effective_minutes = 0;
            open.status = AttendanceStatus::OvertimeAnomaly;
        } else {
            open.effective_minutes = minutes;
            open.status = AttendanceStatus::Completed;
        }

        sqlx::query(
            "UPDATE attendance_records SET check_out_at = $1, effective_minutes = $2, status = $3 WHERE id = $4",
        )
        .bind(now.to_rfc3339())
        .bind(open.effective_minutes)
        .bind(status_to_str(&open.status))
        .bind(&open.id)
        .execute(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

        return Ok(Json(open));
    }

    let record = AttendanceRecord {
        id: format!("att-{}", Uuid::new_v4()),
        activity_id: payload.activity_id,
        volunteer_id: payload.volunteer_id,
        check_in_at: now,
        check_out_at: None,
        effective_minutes: 0,
        status: AttendanceStatus::CheckedIn,
        method: CheckInMethod::CodeSelf,
        audit: None,
    };

    sqlx::query(
        "INSERT INTO attendance_records (id, activity_id, volunteer_id, check_in_at, check_out_at, effective_minutes, status, method, audit_json) VALUES ($1, $2, $3, $4, NULL, 0, $5, $6, NULL)",
    )
    .bind(&record.id)
    .bind(&record.activity_id)
    .bind(&record.volunteer_id)
    .bind(record.check_in_at.to_rfc3339())
    .bind(status_to_str(&record.status))
    .bind("code_self")
    .execute(&ctx.pool)
    .await
    .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(record))
}

async fn backfill_record(
    State(ctx): State<AppContext>,
    Path(record_id): Path<String>,
    Json(payload): Json<BackfillPayload>,
) -> Result<Json<AttendanceRecord>, (StatusCode, Json<ApiError>)> {
    let records = load_attendance(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let Some(mut rec) = records.into_iter().find(|r| r.id == record_id) else {
        return Err(err_resp(StatusCode::NOT_FOUND, "未找到待补录记录"));
    };

    let minutes = calculate_duration_minutes(rec.check_in_at, payload.adjusted_check_out_at)
        .map_err(|e| err_resp(StatusCode::BAD_REQUEST, e))?;
    if minutes <= 0 || minutes > OVERTIME_ANOMALY_MINUTES {
        return Err(err_resp(
            StatusCode::BAD_REQUEST,
            "补录有效时长需在 1 分钟至 12 小时之间",
        ));
    }

    let audit = AuditEntry {
        operator: payload.operator,
        reason: payload.reason,
        note: payload.note,
        original_check_out_at: rec.check_out_at,
        adjusted_check_out_at: payload.adjusted_check_out_at,
        adjusted_at: Utc::now(),
    };
    let audit_json = serde_json::to_string(&audit)
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    rec.check_out_at = Some(payload.adjusted_check_out_at);
    rec.effective_minutes = minutes;
    rec.status = AttendanceStatus::Backfilled;
    rec.audit = Some(audit);

    sqlx::query(
        "UPDATE attendance_records SET check_out_at = $1, effective_minutes = $2, status = $3, audit_json = $4 WHERE id = $5",
    )
    .bind(payload.adjusted_check_out_at.to_rfc3339())
    .bind(minutes)
    .bind("backfilled")
    .bind(audit_json)
    .bind(&rec.id)
    .execute(&ctx.pool)
    .await
    .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(rec))
}

async fn workload_report(
    State(ctx): State<AppContext>,
) -> Result<Json<Vec<VolunteerWorkloadSummary>>, (StatusCode, Json<ApiError>)> {
    let volunteers = load_volunteers(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let activities = load_activities(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
    let attendance = load_attendance(&ctx.pool)
        .await
        .map_err(|e| err_resp(StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    Ok(Json(compute_volunteer_workloads(
        &volunteers,
        &activities,
        &attendance,
        Utc::now(),
    )))
}

/// Serve embedded Vite `dist/` assets with SPA fallback to `index.html`.
async fn serve_embedded_frontend(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let requested = if path.is_empty() { "index.html" } else { path };

    let asset = FrontendAssets::get(requested).or_else(|| FrontendAssets::get("index.html"));
    match asset {
        Some(file) => {
            let mime = mime_guess::from_path(requested).first_or_octet_stream();
            (
                [(header::CONTENT_TYPE, mime.as_ref().to_string())],
                file.data.into_owned(),
            )
                .into_response()
        }
        None => (
            StatusCode::NOT_FOUND,
            "Frontend dist/ assets not embedded. Run `npm run build` before `cargo build --release`.",
        )
            .into_response(),
    }
}

#[tokio::main]
async fn main() {
    // Install SQLite + PostgreSQL drivers for sqlx::AnyPool
    sqlx::any::install_default_drivers();

    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "sqlite:volunteer.db?mode=rwc".to_string());
    let bind_addr = std::env::var("BIND_ADDR").unwrap_or_else(|_| "0.0.0.0:3000".to_string());

    let pool = AnyPoolOptions::new()
        .max_connections(8)
        .connect(&database_url)
        .await
        .expect("Failed to connect to SQLite / PostgreSQL database");

    init_schema(&pool)
        .await
        .expect("Failed to initialize database schema");

    let ctx = AppContext { pool };

    let api_router = Router::new()
        .route("/health", get(health))
        .route("/activities", get(list_activities).post(create_activity))
        .route("/registrations", post(register_volunteer))
        .route("/attendance/check", post(check_in_or_out))
        .route("/attendance/{id}/backfill", post(backfill_record))
        .route("/reports/workload", get(workload_report))
        .with_state(ctx);

    let app = Router::new()
        .nest("/api", api_router)
        .fallback(serve_embedded_frontend)
        .layer(CorsLayer::permissive());

    let listener = tokio::net::TcpListener::bind(&bind_addr)
        .await
        .expect("Failed to bind server port");
    println!(
        "Community Volunteer single-binary server listening on http://{} (DB: {})",
        bind_addr, database_url
    );
    axum::serve(listener, app).await.unwrap();
}
