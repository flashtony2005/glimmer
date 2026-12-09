import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  RefreshCw,
  Copy,
  Check,
  QrCode,
  Download,
  ExternalLink,
  ImageDown,
  MessageSquareText,
} from 'lucide-react';
import { buildCheckInQrUrl, buildRegisterQrUrl } from '../domain/stateMachine';
import { formatDateTimeShort } from '../domain/workload';
import type { Activity } from '../domain/types';

export type QrBoxMode = 'checkin' | 'wechat_checkin' | 'register';

interface QrCodeBoxProps {
  activity: Activity;
  mode?: QrBoxMode;
  size?: number;
  onRefreshCode?: (activityId: string) => void;
  onSimulateScan?: (activityId: string) => void;
  compact?: boolean;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number,
): number {
  const chars = Array.from(text);
  let line = '';
  let currentY = y;
  let linesDrawn = 0;

  for (let i = 0; i < chars.length; i += 1) {
    const testLine = line + chars[i];
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      linesDrawn += 1;
      if (linesDrawn >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, currentY);
        return currentY + lineHeight;
      }
      ctx.fillText(line, x, currentY);
      line = chars[i];
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function QrCodeBox({
  activity,
  mode = 'checkin',
  size = 200,
  onRefreshCode,
  onSimulateScan,
  compact = false,
}: QrCodeBoxProps) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'none' | 'link' | 'notice' | 'code'>('none');

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'http://localhost:3000';

  const qrPayload =
    mode === 'register'
      ? buildRegisterQrUrl(origin, activity)
      : buildCheckInQrUrl(origin, activity);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0F2622',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrPayload, size]);

  const triggerCopied = (kind: 'link' | 'notice' | 'code') => {
    setCopiedType(kind);
    window.setTimeout(() => setCopiedType('none'), 2200);
  };

  const handleCopyText = async (text: string, kind: 'link' | 'notice' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored in headless/restricted clipboard contexts
    }
    triggerCopied(kind);
  };

  const handleDownloadPng = () => {
    if (!dataUrl) return;
    const anchor = document.createElement('a');
    anchor.href = dataUrl;
    const suffix =
      mode === 'register'
        ? '微信报名二维码'
        : mode === 'wechat_checkin'
          ? '微信群签到二维码'
          : '现场签到二维码';
    anchor.download = `${activity.title}_${suffix}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const handleDownloadEditorialPoster = async (variant: 'register' | 'checkin') => {
    if (!dataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 750;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Porcelain background
    ctx.fillStyle = '#F4F6F5';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Deep Celadon-Pine header
    ctx.fillStyle = '#0F2622';
    ctx.fillRect(0, 0, canvas.width, 196);

    // Fine warm-jade hairline accent inside header
    ctx.fillStyle = '#2B6E63';
    ctx.fillRect(56, 48, 44, 3);

    ctx.fillStyle = '#A7D8CE';
    ctx.font = '500 22px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      variant === 'register' ? '邻里微光 · 社区志愿服务招募' : '邻里微光 · 社区志愿群签到',
      56,
      88,
    );

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 40px "Noto Serif SC", "Noto Sans SC", serif';
    ctx.fillText(
      variant === 'register' ? '微信扫码 · 免登录报名志愿工作' : '微信扫码 · 自助签到与签退计时',
      56,
      146,
    );

    // Crisp porcelain-paper card
    drawRoundedRect(ctx, 40, 224, 670, 810, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#DCE4E0';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Kicker metadata
    ctx.fillStyle = '#0E6B61';
    ctx.font = '600 23px "Noto Sans SC", system-ui, sans-serif';
    ctx.fillText(
      variant === 'register'
        ? `${activity.category}  ·  招募 ${activity.capacity} 人`
        : `${activity.category}  ·  现场动态签到码 ${activity.checkInCode}`,
      80,
      284,
    );

    // Title
    ctx.fillStyle = '#12211D';
    ctx.font = '700 34px "Noto Serif SC", "Noto Sans SC", serif';
    let nextY = drawWrappedText(ctx, activity.title, 80, 340, 590, 48, 2);

    // Time & Location
    ctx.fillStyle = '#5A6D66';
    ctx.font = '400 23px "Noto Sans SC", system-ui, sans-serif';
    nextY += 16;
    ctx.fillText(
      `时间：${formatDateTimeShort(activity.startTime)} 至 ${formatDateTimeShort(activity.endTime).slice(11)}`,
      80,
      nextY,
    );
    nextY += 38;
    drawWrappedText(ctx, `地点：${activity.location}`, 80, nextY, 590, 34, 2);

    // Hairline divider
    ctx.strokeStyle = '#E6ECE9';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(80, 520);
    ctx.lineTo(670, 520);
    ctx.stroke();

    // Draw crisp QR centered
    const qrImg = new Image();
    qrImg.onload = () => {
      const qrDrawSize = 330;
      const qrX = (canvas.width - qrDrawSize) / 2;
      const qrY = 556;
      ctx.drawImage(qrImg, qrX, qrY, qrDrawSize, qrDrawSize);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#12211D';
      ctx.font = '600 26px "Noto Serif SC", "Noto Sans SC", serif';
      ctx.fillText(
        variant === 'register'
          ? '微信扫一扫 · 或长按识别二维码报名'
          : '微信长按识别二维码 · 立即签到 / 签退',
        canvas.width / 2,
        942,
      );

      ctx.fillStyle = '#5A6D66';
      ctx.font = '400 21px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(
        variant === 'register'
          ? '填写姓名与手机号即可报名 · 无需注册密码'
          : `系统自动带入 6 位签到码 ${activity.checkInCode} · 严格按时间差累计工时`,
        canvas.width / 2,
        984,
      );

      const posterUrl = canvas.toDataURL('image/png');
      const anchor = document.createElement('a');
      anchor.href = posterUrl;
      anchor.download = `${activity.title}_${variant === 'register' ? '微信招募海报' : '微信群签到海报'}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    };
    qrImg.src = dataUrl;
  };

  const weChatCheckInNotice = `【志愿签到通知】${activity.title}\n时间：${formatDateTimeShort(activity.startTime)} 至 ${formatDateTimeShort(activity.endTime).slice(11)}\n地点：${activity.location}\n动态 6 位签到码：${activity.checkInCode}\n请到岗的志愿者点击下方链接或长按群内海报扫码完成签到/签退：\n${qrPayload}`;

  return (
    <div className="flex flex-col items-center text-center">
      {/* Architectural Viewfinder QR Frame */}
      <div
        className="relative flex items-center justify-center rounded-xl border border-[#DCE4E0] bg-white p-3.5 shadow-[0_2px_10px_rgba(15,38,34,0.04)]"
        style={{ width: size + 28, height: size + 28 }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 border-l-2 border-t-2 border-[#0E6B61]/45 rounded-tl-xs"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 top-2 h-3.5 w-3.5 border-r-2 border-t-2 border-[#0E6B61]/45 rounded-tr-xs"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 left-2 h-3.5 w-3.5 border-b-2 border-l-2 border-[#0E6B61]/45 rounded-bl-xs"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2 h-3.5 w-3.5 border-b-2 border-r-2 border-[#0E6B61]/45 rounded-br-xs"
        />

        {dataUrl ? (
          <img
            src={dataUrl}
            alt={
              mode === 'register'
                ? `${activity.title} 微信扫码报名二维码`
                : mode === 'wechat_checkin'
                  ? `${activity.title} 微信群签到二维码`
                  : `${activity.title} 现场亮码签到二维码`
            }
            width={size}
            height={size}
            className="block rounded-xs"
          />
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 text-[#5A6D66]">
            <QrCode className="h-10 w-10" aria-hidden="true" />
            <span className="text-xs">正在生成本地二维码</span>
          </div>
        )}
      </div>

      {mode === 'register' ? (
        <div className={compact ? 'mt-4 w-full space-y-3' : 'mt-5 w-full space-y-3.5'}>
          <div>
            <p className="text-xs font-medium text-[#12211D]">
              保存海报发到微信群 / 朋友圈，居民扫码即可免登录报名
            </p>
            <p className="mt-1.5 truncate rounded-lg border border-[#E2E8E5] bg-[#F4F6F5] px-3 py-1.5 font-mono text-[11px] text-[#5A6D66]">
              {qrPayload}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadEditorialPoster('register')}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0A564E] disabled:opacity-50 whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
              保存微信招募海报
            </button>

            {onSimulateScan && (
              <button
                type="button"
                onClick={() => onSimulateScan(activity.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C4DFD9] bg-[#EAF4F2] px-3.5 py-2 text-xs font-medium text-[#0B534B] transition-colors hover:bg-[#DCEEE9] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                模拟扫码打开报名页
              </button>
            )}

            <button
              type="button"
              onClick={() => handleCopyText(qrPayload, 'link')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:bg-[#F4F6F5] whitespace-nowrap"
            >
              {copiedType === 'link' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#0E6B61]" aria-hidden="true" />
                  已复制链接
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  复制微信链接
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:bg-[#F4F6F5] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              仅保存二维码
            </button>
          </div>

          <p className="text-[11px] leading-relaxed text-[#5A6D66]">
            海报与二维码已内嵌活动信息，发到微信后任意手机扫码均可直接打开报名页；单机模式下可复制回执发群，部署 Rust 服务端后多人扫码将实时汇总至同一数据库。
          </p>
        </div>
      ) : mode === 'wechat_checkin' ? (
        <div className="mt-5 w-full space-y-3.5">
          <div>
            <p className="text-xs text-[#5A6D66]">
              已内嵌本场动态签到码{' '}
              <span className="font-mono font-semibold text-[#12211D] tabular-nums">
                {activity.checkInCode}
              </span>
              ，发到微信群即可长按识别签到或签退
            </p>
            <p className="mt-1.5 truncate rounded-lg border border-[#E2E8E5] bg-[#F4F6F5] px-3 py-1.5 font-mono text-[11px] text-[#5A6D66]">
              {qrPayload}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadEditorialPoster('checkin')}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E6B61] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0A564E] disabled:opacity-50 whitespace-nowrap"
            >
              <ImageDown className="h-3.5 w-3.5" aria-hidden="true" />
              保存微信群签到海报
            </button>

            <button
              type="button"
              onClick={() => handleCopyText(weChatCheckInNotice, 'notice')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#C4DFD9] bg-[#EAF4F2] px-3.5 py-2 text-xs font-medium text-[#0B534B] transition-colors hover:bg-[#DCEEE9] whitespace-nowrap"
            >
              {copiedType === 'notice' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[#0E6B61]" aria-hidden="true" />
                  已复制群签到文案
                </>
              ) : (
                <>
                  <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                  复制群签到文案
                </>
              )}
            </button>

            {onSimulateScan && (
              <button
                type="button"
                onClick={() => onSimulateScan(activity.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:border-[#0E6B61] hover:text-[#0E6B61] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                模拟扫码打开手机签到页
              </button>
            )}

            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:bg-[#F4F6F5] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              仅保存二维码
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className={compact ? 'mt-3.5 w-full' : 'mt-5 w-full'}>
            <p className="text-xs text-[#5A6D66]">现场动态 6 位签到码</p>
            <div className="mt-1.5 flex items-center justify-center gap-2.5">
              <span
                data-testid="activity-checkin-code"
                className="font-mono text-3xl font-semibold tracking-[0.24em] text-[#0F2622] tabular-nums"
              >
                {activity.checkInCode}
              </span>
              <button
                type="button"
                onClick={() => handleCopyText(activity.checkInCode, 'code')}
                aria-label="复制 6 位签到码"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE4E0] bg-white text-[#5A6D66] transition-colors hover:bg-[#F4F6F5] hover:text-[#12211D]"
              >
                {copiedType === 'code' ? (
                  <Check className="h-4 w-4 text-[#0E6B61]" aria-hidden="true" />
                ) : (
                  <Copy className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="mt-1.5 text-xs text-[#5A6D66] font-mono tabular-nums">
              更新时间：{formatDateTimeShort(activity.codeUpdatedAt)}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {onRefreshCode && (
              <button
                type="button"
                onClick={() => onRefreshCode(activity.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:bg-[#F4F6F5] hover:text-[#12211D] whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                刷新签到码（旧码立即失效）
              </button>
            )}
            {onSimulateScan && (
              <button
                type="button"
                onClick={() => onSimulateScan(activity.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C4DFD9] bg-[#EAF4F2] px-3.5 py-2 text-xs font-medium text-[#0B534B] transition-colors hover:bg-[#DCEEE9] whitespace-nowrap"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                模拟扫码签到
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={!dataUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE4E0] bg-white px-3.5 py-2 text-xs font-medium text-[#2A3F38] transition-colors hover:bg-[#F4F6F5] disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              保存图片
            </button>
          </div>
        </>
      )}
    </div>
  );
}
