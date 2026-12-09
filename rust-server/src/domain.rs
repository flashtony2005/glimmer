use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

pub const OVERTIME_ANOMALY_MINUTES: i64 = 12 * 60;
pub const MISSING_CHECKOUT_GRACE_HOURS: i64 = 2;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AttendanceStatus {
    CheckedIn,
    Completed,
    MissingCheckout,
    OvertimeAnomaly,
    Backfilled,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckInMethod {
    QrSelf,
    CodeSelf,
    AdminProxy,
    Backfill,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Volunteer {
    pub id: String,
    pub code: String,
    pub name: String,
    pub phone: String,
    pub community_group: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Activity {
    pub id: String,
    pub title: String,
    pub category: String,
    pub location: String,
    pub description: String,
    pub start_time: DateTime<Utc>,
    pub end_time: DateTime<Utc>,
    pub capacity: usize,
    pub check_in_code: String,
    pub code_updated_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Registration {
    pub id: String,
    pub activity_id: String,
    pub volunteer_id: String,
    pub channel: String,
    pub status: String,
    pub registered_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AuditEntry {
    pub operator: String,
    pub reason: String,
    pub note: Option<String>,
    pub original_check_out_at: Option<DateTime<Utc>>,
    pub adjusted_check_out_at: DateTime<Utc>,
    pub adjusted_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AttendanceRecord {
    pub id: String,
    pub activity_id: String,
    pub volunteer_id: String,
    pub check_in_at: DateTime<Utc>,
    pub check_out_at: Option<DateTime<Utc>>,
    pub effective_minutes: i64,
    pub status: AttendanceStatus,
    pub method: CheckInMethod,
    pub audit: Option<AuditEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VolunteerWorkloadSummary {
    pub volunteer: Volunteer,
    pub activity_count: usize,
    pub valid_session_count: usize,
    pub active_session_count: usize,
    pub anomaly_count: usize,
    pub total_minutes: i64,
    pub total_hours: f64,
    pub last_service_at: Option<DateTime<Utc>>,
}

/// Normalize mainland China mobile number (strip non-digits and leading 86).
pub fn normalize_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() == 13 && digits.starts_with("86") {
        digits[2..].to_string()
    } else {
        digits
    }
}

/// Validate 11-digit mainland China mobile number.
pub fn is_valid_phone(raw: &str) -> bool {
    let p = normalize_phone(raw);
    let bytes = p.as_bytes();
    bytes.len() == 11 && bytes[0] == b'1' && (b'3'..=b'9').contains(&bytes[1])
}

/// Mask middle 4 digits for PII protection (e.g. 138****8812).
pub fn mask_phone(raw: &str) -> String {
    let p = normalize_phone(raw);
    if p.len() != 11 {
        return raw.to_string();
    }
    format!("{}****{}", &p[..3], &p[7..])
}

/// Strict minute-level difference: floor((check_out - check_in) / 60s).
pub fn calculate_duration_minutes(
    check_in: DateTime<Utc>,
    check_out: DateTime<Utc>,
) -> Result<i64, &'static str> {
    if check_out < check_in {
        return Err("签退时间早于签到时间，无法结算");
    }
    Ok((check_out - check_in).num_minutes())
}

/// Evaluate live effective status (detects forgotten check-out past end_time + 2h grace).
pub fn evaluate_record_status(
    record: &AttendanceRecord,
    activity: Option<&Activity>,
    now: DateTime<Utc>,
) -> AttendanceStatus {
    if record.status != AttendanceStatus::CheckedIn {
        return record.status.clone();
    }
    if let Some(act) = activity {
        if now > act.end_time + Duration::hours(MISSING_CHECKOUT_GRACE_HOURS) {
            return AttendanceStatus::MissingCheckout;
        }
    }
    if now - record.check_in_at > Duration::minutes(OVERTIME_ANOMALY_MINUTES) {
        return AttendanceStatus::MissingCheckout;
    }
    AttendanceStatus::CheckedIn
}

/// Aggregate strict verified workload across volunteers (1:1 parity with TypeScript engine).
pub fn compute_volunteer_workloads(
    volunteers: &[Volunteer],
    activities: &[Activity],
    attendance: &[AttendanceRecord],
    now: DateTime<Utc>,
) -> Vec<VolunteerWorkloadSummary> {
    let activity_map: HashMap<&str, &Activity> =
        activities.iter().map(|a| (a.id.as_str(), a)).collect();

    let mut summaries: Vec<VolunteerWorkloadSummary> = volunteers
        .iter()
        .map(|volunteer| {
            let mut activity_ids = HashSet::new();
            let mut valid_session_count = 0;
            let mut active_session_count = 0;
            let mut anomaly_count = 0;
            let mut total_minutes = 0_i64;
            let mut last_service_at: Option<DateTime<Utc>> = None;

            for rec in attendance.iter().filter(|r| r.volunteer_id == volunteer.id) {
                let act = activity_map.get(rec.activity_id.as_str()).copied();
                let status = evaluate_record_status(rec, act, now);

                if last_service_at.map_or(true, |prev| rec.check_in_at > prev) {
                    last_service_at = Some(rec.check_in_at);
                }

                match status {
                    AttendanceStatus::Completed | AttendanceStatus::Backfilled => {
                        valid_session_count += 1;
                        total_minutes += rec.effective_minutes;
                        activity_ids.insert(rec.activity_id.as_str());
                    }
                    AttendanceStatus::CheckedIn => {
                        active_session_count += 1;
                        activity_ids.insert(rec.activity_id.as_str());
                    }
                    AttendanceStatus::MissingCheckout | AttendanceStatus::OvertimeAnomaly => {
                        anomaly_count += 1;
                    }
                }
            }

            let total_hours = ((total_minutes as f64 / 60.0) * 100.0).round() / 100.0;
            VolunteerWorkloadSummary {
                volunteer: volunteer.clone(),
                activity_count: activity_ids.len(),
                valid_session_count,
                active_session_count,
                anomaly_count,
                total_minutes,
                total_hours,
                last_service_at,
            }
        })
        .collect();

    summaries.sort_by(|a, b| {
        b.total_minutes
            .cmp(&a.total_minutes)
            .then_with(|| a.volunteer.code.cmp(&b.volunteer.code))
    });
    summaries
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_phone_and_duration_parity() {
        assert!(is_valid_phone("+86 138-1024-8812"));
        assert_eq!(mask_phone("13810248812"), "138****8812");

        let start = DateTime::parse_from_rfc3339("2026-12-08T08:00:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let end = DateTime::parse_from_rfc3339("2026-12-08T10:15:30Z")
            .unwrap()
            .with_timezone(&Utc);
        assert_eq!(calculate_duration_minutes(start, end).unwrap(), 135);
        assert!(calculate_duration_minutes(end, start).is_err());
    }
}
