import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";

const EMAIL_LOGO_CID = "vinylcard-logo";
const EMAIL_LOGO_FALLBACK_URL = "https://bu.dusays.com/2025/12/28/695147de20c81.jpg";
const EMAIL_LOGO_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "assets",
  "email-logo.jpg"
);

function getInlineLogoMeta(): {
  src: string;
  attachments: Array<{
    filename: string;
    path: string;
    cid: string;
    contentType: string;
    contentDisposition: "inline";
  }>;
} {
  if (fs.existsSync(EMAIL_LOGO_PATH)) {
    return {
      src: `cid:${EMAIL_LOGO_CID}`,
      attachments: [
        {
          filename: "vinylcard-logo.jpg",
          path: EMAIL_LOGO_PATH,
          cid: EMAIL_LOGO_CID,
          contentType: "image/jpeg",
          contentDisposition: "inline",
        },
      ],
    };
  }
  return { src: EMAIL_LOGO_FALLBACK_URL, attachments: [] };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function resolveFromAddress(
  fromRaw: string,
  user: string
): string | { name: string; address: string } {
  const cleanUser = user.trim();
  const raw = fromRaw.trim();
  if (!raw) {
    return cleanUser ? { name: "VinylCard 唱片社区", address: cleanUser } : "";
  }
  const bracketMatch = raw.match(/^(.*)<([^>]+)>$/);
  if (bracketMatch) {
    const name = bracketMatch[1].trim().replace(/^["']|["']$/g, "");
    const address = bracketMatch[2].trim();
    if (address) {
      return name ? { name, address } : address;
    }
  }
  if (raw.includes("@")) {
    return raw;
  }
  // If only a display name is configured (e.g. SMTP_FROM=VinylCard唱片社区),
  // automatically attach SMTP_USER so strict providers like QQ Mail accept it.
  return cleanUser ? { name: raw, address: cleanUser } : "";
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST || "").trim();
  const user = (process.env.SMTP_USER || "").trim();
  const pass = (process.env.SMTP_PASS || "").trim();
  const portRaw = Number.parseInt((process.env.SMTP_PORT || "").trim(), 10);
  const secureEnv = (process.env.SMTP_SECURE || "").trim().toLowerCase();
  const port = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : secureEnv === "false" ? 587 : 465;
  const secure = secureEnv ? secureEnv === "true" || secureEnv === "1" : port === 465;
  const from = resolveFromAddress(process.env.SMTP_FROM || "", user);

  return { host, port, secure, user, pass, from };
}

export function isSmtpConfigured(): boolean {
  const cfg = getSmtpConfig();
  return Boolean(cfg.host && cfg.user && cfg.pass && cfg.from);
}

export function formatSafeSmtpError(err: unknown): string {
  if (!err || typeof err !== "object") return String(err);
  const e = err as {
    code?: string;
    responseCode?: number;
    command?: string;
    message?: string;
  };
  return [
    e.code ? `code=${e.code}` : "",
    e.responseCode ? `status=${e.responseCode}` : "",
    e.command ? `cmd=${e.command}` : "",
    e.message ? `msg=${e.message}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function renderVinylCodeEmailHtml(params: {
  titleTag: string;
  catalogLeft: string;
  catalogRight: string;
  headline: string;
  subtitle: string;
  greeting: string;
  leadText: string;
  codeLabel: string;
  code: string;
  expiresMinutes: number;
  tipOneLabel: string;
  tipOneText: string;
  tipTwoLabel: string;
  tipTwoText: string;
  preheader: string;
  logoSrc: string;
}): string {
  const safeTitle = escapeHtml(params.titleTag);
  const safeCatLeft = escapeHtml(params.catalogLeft);
  const safeCatRight = escapeHtml(params.catalogRight);
  const safeHeadline = escapeHtml(params.headline);
  const safeSubtitle = escapeHtml(params.subtitle);
  const safeGreeting = escapeHtml(params.greeting);
  const safeLead = escapeHtml(params.leadText);
  const safeCodeLabel = escapeHtml(params.codeLabel);
  const safeCode = escapeHtml(params.code);
  const safeMinutes = escapeHtml(String(params.expiresMinutes));
  const safeTipOneLabel = escapeHtml(params.tipOneLabel);
  const safeTipOneText = escapeHtml(params.tipOneText);
  const safeTipTwoLabel = escapeHtml(params.tipTwoLabel);
  const safeTipTwoText = escapeHtml(params.tipTwoText);
  const safePreheader = escapeHtml(params.preheader);
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#F2EFEA;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif;color:#18181B;-webkit-font-smoothing:antialiased;">
  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${safePreheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F2EFEA;padding:36px 16px;">
    <tr>
      <td align="center">
        <!-- Main Vinyl Sleeve Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:520px;background-color:#FFFFFF;border:1px solid #E3DDD3;border-radius:20px;overflow:hidden;box-shadow:0 16px 40px rgba(20,20,22,0.08);">
          <!-- Obsidian Sleeve Header -->
          <tr>
            <td style="background-color:#141416;background-image:linear-gradient(135deg,#1C1C20 0%,#111113 100%);padding:28px 32px 26px;">
              <!-- Top Catalog Line -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">
                <tr>
                  <td style="font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;font-size:10px;letter-spacing:2px;color:#A1A1AA;text-transform:uppercase;">
                    ${safeCatLeft}
                  </td>
                  <td align="right" style="font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;font-size:10px;letter-spacing:1.5px;color:#71717A;text-transform:uppercase;">
                    ${safeCatRight}
                  </td>
                </tr>
              </table>

              <!-- Website Brand Icon + Headline -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td width="72" valign="middle" style="padding-right:16px;">
                    <img
                      src="${escapeHtml(params.logoSrc)}"
                      alt="VinylCard"
                      width="56"
                      height="56"
                      style="display:block;width:56px;height:56px;border-radius:14px;border:1px solid rgba(255,255,255,0.18);object-fit:cover;background-color:#FFFFFF;"
                    />
                  </td>
                  <td valign="middle">
                    <h1 style="margin:0 0 6px;font-size:21px;font-weight:700;letter-spacing:-0.2px;color:#FAFAFA;line-height:1.3;">
                      ${safeHeadline}
                    </h1>
                    <p style="margin:0;font-size:13px;color:#A1A1AA;line-height:1.4;">
                      ${safeSubtitle}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Vermilion Accent Strip (Obi Ribbon) -->
          <tr>
            <td style="height:3px;line-height:3px;font-size:0;background-color:#D94B2B;">&nbsp;</td>
          </tr>

          <!-- Card Body -->
          <tr>
            <td style="padding:32px 32px 28px;">
              <p style="margin:0 0 10px;font-size:15px;font-weight:600;color:#18181B;line-height:1.5;">
                ${safeGreeting}
              </p>
              <p style="margin:0 0 24px;font-size:14px;color:#52525B;line-height:1.75;">
                ${safeLead}
              </p>

              <!-- Archival Serial Ticket / Code Block -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;background-color:#FAF8F4;border:1px dashed #D6CEC1;border-radius:14px;">
                <tr>
                  <td align="center" style="padding:22px 20px 20px;">
                    <div style="margin:0 0 10px;font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;font-size:10px;font-weight:600;letter-spacing:2.4px;color:#8A8175;text-transform:uppercase;">
                      ${safeCodeLabel}
                    </div>
                    <div style="margin:0 0 12px;font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#141416;line-height:1.2;padding-left:10px;user-select:all;-webkit-user-select:all;">${safeCode}</div>
                    <div style="display:inline-block;padding:4px 12px;background-color:#FFFFFF;border:1px solid #E6E0D6;border-radius:999px;font-size:11px;color:#716A60;">
                      有效期 <strong style="color:#D94B2B;font-weight:600;">${safeMinutes} 分钟</strong> &middot; 双击即可复制
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Security Tips Card -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F7F5F1;border-radius:12px;border-left:3px solid #D94B2B;">
                <tr>
                  <td style="padding:14px 18px;">
                    <p style="margin:0 0 6px;font-size:12px;color:#3F3F46;line-height:1.65;">
                      <strong style="color:#18181B;">${safeTipOneLabel}</strong>${safeTipOneText}
                    </p>
                    <p style="margin:0;font-size:12px;color:#52525B;line-height:1.65;">
                      <strong style="color:#18181B;">${safeTipTwoLabel}</strong>${safeTipTwoText}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Divider -->
          <tr>
            <td style="padding:0 32px;">
              <div style="height:1px;line-height:1px;font-size:0;background-color:#ECE7DF;">&nbsp;</div>
            </td>
          </tr>

          <!-- Editorial Footer -->
          <tr>
            <td style="padding:20px 32px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:11px;color:#8A8175;line-height:1.7;">
                    此邮件由系统自动发送，请勿直接回复。<br />
                    <span style="font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;font-size:10px;letter-spacing:1.2px;color:#A8A095;">&copy; ${year} VINYLCARD &middot; ARCHIVE YOUR SOUND</span>
                  </td>
                  <td align="right" valign="bottom" style="font-family:'SF Mono','JetBrains Mono',Menlo,Consolas,monospace;font-size:10px;letter-spacing:1.5px;color:#C4BCB0;text-transform:uppercase;">
                    HI-FI
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`.trim();
}

function createTransporter(cfg: ReturnType<typeof getSmtpConfig>) {
  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function sendPasswordResetCodeEmail(params: {
  to: string;
  nickname: string;
  code: string;
  expiresMinutes: number;
}): Promise<void> {
  const cfg = getSmtpConfig();
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.from) {
    throw new Error("SMTP 发信服务尚未配置");
  }

  const transporter = createTransporter(cfg);
  const displayName = params.nickname || "藏家";

  const text = [
    `VinylCard · 唱片档案社区`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `你好，${displayName}：`,
    ``,
    `你正在通过绑定邮箱重置账号登录密码。`,
    `你的一次性验证码为：`,
    ``,
    `    ${params.code}`,
    ``,
    `该验证码将在 ${params.expiresMinutes} 分钟内有效，且仅可使用一次。`,
    `请勿将验证码透露给任何人。如果这不是你本人的操作，请直接忽略此邮件，你的原密码不会被修改。`,
    ``,
    `— VinylCard 唱片档案社区`,
    `此邮件由系统自动发送，请勿直接回复。`,
  ].join("\n");

  const logoMeta = getInlineLogoMeta();

  const html = renderVinylCodeEmailHtml({
    titleTag: "VinylCard 密码重置验证码",
    catalogLeft: "VINYLCARD · SECURITY",
    catalogRight: "SIDE A · 33⅓ RPM",
    headline: "重置你的登录密码",
    subtitle: "唱片档案社区 · 账号安全验证",
    greeting: `你好，${displayName}`,
    leadText: "我们收到了你的密码重置请求。请在登录弹窗的找回密码页面中，输入下方 6 位一次性验证码以设置新密码：",
    codeLabel: "ONE-TIME VERIFICATION CODE",
    code: params.code,
    expiresMinutes: params.expiresMinutes,
    tipOneLabel: "单次有效：",
    tipOneText: "该验证码仅可使用一次，重设密码成功后将自动退出所有设备上的旧登录状态。",
    tipTwoLabel: "如非本人操作：",
    tipTwoText: "请直接忽略本邮件并勿将验证码透露给他人，你的原密码不会被修改。",
    preheader: `你的一次性密码重置验证码是 ${params.code}，${params.expiresMinutes} 分钟内有效。`,
    logoSrc: logoMeta.src,
  });

  await transporter.sendMail({
    from: cfg.from,
    to: params.to,
    subject: "VinylCard 密码重置验证码",
    headers: {
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "OOF, AutoReply",
    },
    attachments: logoMeta.attachments,
    text,
    html,
  });
}

export async function sendRegistrationVerifyCodeEmail(params: {
  to: string;
  code: string;
  expiresMinutes: number;
}): Promise<void> {
  const cfg = getSmtpConfig();
  if (!cfg.host || !cfg.user || !cfg.pass || !cfg.from) {
    throw new Error("SMTP 发信服务尚未配置");
  }

  const transporter = createTransporter(cfg);

  const text = [
    `VinylCard · 唱片档案社区`,
    `━━━━━━━━━━━━━━━━━━━━`,
    ``,
    `你好，欢迎来到 VinylCard：`,
    ``,
    `你正在使用此邮箱注册 VinylCard 账号。`,
    `你的注册邮箱验证码为：`,
    ``,
    `    ${params.code}`,
    ``,
    `该验证码将在 ${params.expiresMinutes} 分钟内有效，且仅可使用一次。`,
    `如非本人操作，请直接忽略本邮件。`,
    ``,
    `— VinylCard 唱片档案社区`,
    `此邮件由系统自动发送，请勿直接回复。`,
  ].join("\n");

  const logoMeta = getInlineLogoMeta();

  const html = renderVinylCodeEmailHtml({
    titleTag: "VinylCard 注册邮箱验证码",
    catalogLeft: "VINYLCARD · WELCOME",
    catalogRight: "SIDE A · 33⅓ RPM",
    headline: "验证你的注册邮箱",
    subtitle: "唱片档案社区 · 新成员入驻验证",
    greeting: "你好，未来的唱片藏家",
    leadText: "欢迎加入 VinylCard！请在注册页面输入下方 6 位一次性验证码，完成邮箱验证后即可创建你的专属账号：",
    codeLabel: "EMAIL VERIFICATION CODE",
    code: params.code,
    expiresMinutes: params.expiresMinutes,
    tipOneLabel: "单次有效：",
    tipOneText: `该验证码将在 ${params.expiresMinutes} 分钟内失效，完成注册验证后立即作废。`,
    tipTwoLabel: "如非本人操作：",
    tipTwoText: "请直接忽略本邮件并勿将验证码透露给他人，不会为你创建任何账号。",
    preheader: `你的 VinylCard 注册邮箱验证码是 ${params.code}，${params.expiresMinutes} 分钟内有效。`,
    logoSrc: logoMeta.src,
  });

  await transporter.sendMail({
    from: cfg.from,
    to: params.to,
    subject: "VinylCard 注册邮箱验证码",
    headers: {
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "OOF, AutoReply",
    },
    attachments: logoMeta.attachments,
    text,
    html,
  });
}
