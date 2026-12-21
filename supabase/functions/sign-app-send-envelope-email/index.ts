// supabase/functions/sign-app-send-envelope-email/index.ts
// -----------------------------------------------------------------------------
// Server-side email dispatch for IUOVA SIGN.
//
// Reads SMTP credentials from Supabase Edge Function Secrets:
//   SIGN_SMTP_HOST, SIGN_SMTP_PORT, SIGN_SMTP_USER, SIGN_SMTP_PASSWORD,
//   SIGN_SMTP_FROM
//   (falls back to SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM)
//
// Optional secrets:
//   SIGN_APP_URL / APP_URL (defaults to request Origin header)
//   ALLOWED_ORIGINS        (comma separated)
// -----------------------------------------------------------------------------

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const FN_NAME = 'sign-app-send-envelope-email';

function corsHeadersFor(req: Request): HeadersInit {
  const envOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowed = [
    'http://localhost:5174',
    'http://localhost:5173',
    'http://127.0.0.1:5174',
    'http://127.0.0.1:5173',
    'https://signapp-git-main-developer2-dcb5.vercel.app',
    'https://sig-git-main-developer2-dcb5.vercel.app',
    ...envOrigins,
  ];
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = allowed.includes(origin) ? origin : (envOrigins[0] ?? 'http://localhost:5173');
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

function getSecret(primary: string, fallback: string): string | undefined {
  const v = Deno.env.get(primary)?.trim();
  if (v) return v;
  const f = Deno.env.get(fallback)?.trim();
  return f || undefined;
}

function smtpConfig(): SmtpConfig {
  const host = getSecret('SIGN_SMTP_HOST', 'SMTP_HOST');
  const rawPort = getSecret('SIGN_SMTP_PORT', 'SMTP_PORT') ?? '465';
  const port = Number(rawPort);
  const user = getSecret('SIGN_SMTP_USER', 'SMTP_USER');
  const pass = getSecret('SIGN_SMTP_PASSWORD', 'SMTP_PASSWORD');
  const from = getSecret('SIGN_SMTP_FROM', 'SMTP_FROM');

  const missing: string[] = [];
  if (!host) missing.push('SIGN_SMTP_HOST');
  if (!Number.isFinite(port) || port <= 0) missing.push('SIGN_SMTP_PORT');
  if (!user) missing.push('SIGN_SMTP_USER');
  if (!pass) missing.push('SIGN_SMTP_PASSWORD');
  if (!from) missing.push('SIGN_SMTP_FROM');

  if (missing.length > 0) {
    throw new Error(`Missing or invalid SMTP configuration: ${missing.join(', ')}`);
  }

  return { host: host!, port, user: user!, pass: pass!, from: from! };
}

function extractEmail(address: string): string {
  const match = address.match(/<([^>]+)>/);
  return (match ? match[1] : address).trim();
}

function formatFromHeader(from: string): string {
  return from.includes('<') ? from : `IUOVA SIGN <${from}>`;
}

function b64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

/** Convert Uint8Array to base64 string, wrapped at 76 chars per RFC 2045. */
function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  const encoded = btoa(bin);
  const maxLine = 76;
  const lines: string[] = [];
  for (let i = 0; i < encoded.length; i += maxLine) {
    lines.push(encoded.slice(i, i + maxLine));
  }
  return lines.join('\r\n');
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  const reader = blob.stream().getReader();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    totalLen += value.length;
  }
  const result = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

async function writeAll(conn: Deno.Conn, data: Uint8Array): Promise<void> {
  let offset = 0;
  while (offset < data.length) {
    const written = await conn.write(data.subarray(offset));
    if (written === 0) {
      throw new Error('SMTP connection closed during write');
    }
    offset += written;
  }
}

interface AttachmentPart {
  filename: string;
  contentType: string;
  data: Uint8Array;
}

/**
 * SMTP client supporting both implicit TLS (port 465) and STARTTLS (e.g. port 587).
 */
async function sendSmtpMail(
  cfg: SmtpConfig,
  to: string,
  subject: string,
  html: string,
  attachments?: AttachmentPart[],
) {
  let conn: Deno.Conn =
    cfg.port === 465
      ? await Deno.connectTls({ hostname: cfg.host, port: cfg.port })
      : await Deno.connect({ hostname: cfg.host, port: cfg.port });

  console.log(`[${FN_NAME}] SMTP connected to ${cfg.host}:${cfg.port} (tls=${cfg.port === 465})`);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const buf = new Uint8Array(8192);

  const readResponse = async (): Promise<string> => {
    let full = '';
    for (;;) {
      const n = await conn.read(buf);
      if (n === null) break;
      full += dec.decode(buf.subarray(0, n));
      const lines = full.split('\r\n');
      const consider = full.endsWith('\r\n') ? lines : lines.slice(0, -1);
      if (consider.some((l) => /^\d{3} /.test(l))) break;
    }
    if (!/^\d{3} /.test(full.trim().split('\r\n').pop() ?? '')) {
      throw new Error('SMTP handshake failed: ' + full.trim());
    }
    return full;
  };

  const send = async (cmd: string, expect?: string) => {
    await writeAll(conn, enc.encode(cmd + '\r\n'));
    const res = await readResponse();
    if (expect && !res.startsWith(expect)) {
      throw new Error(`SMTP expected ${expect} but got: ${res.trim()}`);
    }
    return res;
  };

  try {
    await readResponse(); // server greeting
    await send('EHLO iuova-sign', '250');

    // Upgrade to TLS via STARTTLS when using non-465 ports (e.g. 587 / 2525).
    if (cfg.port !== 465) {
      await send('STARTTLS', '220');
      conn = await Deno.startTls(conn as Deno.TcpConn, { hostname: cfg.host });
      console.log(`[${FN_NAME}] STARTTLS upgraded successfully`);
      await send('EHLO iuova-sign', '250');
    }

    await send('AUTH LOGIN', '334');
    await send(b64(cfg.user), '334');
    await send(b64(cfg.pass), '235');
    await send(`MAIL FROM:<${extractEmail(cfg.from)}>`, '250');
    await send(`RCPT TO:<${extractEmail(to)}>`, '250');
    await send('DATA', '354');
    console.log(`[${FN_NAME}] SMTP authenticated, DATA accepted — sending to ${to}`);

    const date = new Date().toUTCString();
    const msgId = `<${crypto.randomUUID()}@iuova-sign>`;
    const boundary = `----=_Part_${crypto.randomUUID().replace(/-/g, '')}`;
    const hasAttachments = Boolean(attachments && attachments.length > 0);

    const headerLines = [
      `Date: ${date}`,
      `Message-ID: ${msgId}`,
      `From: ${formatFromHeader(cfg.from)}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'MIME-Version: 1.0',
      hasAttachments
        ? `Content-Type: multipart/mixed; boundary="${boundary}"`
        : 'Content-Type: text/html; charset=UTF-8',
    ];
    const headers = headerLines.join('\r\n') + '\r\n\r\n';

    if (hasAttachments && attachments) {
      const htmlPart =
        `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n${html}`;
      await writeAll(conn, enc.encode(headers + htmlPart));

      for (const att of attachments) {
        const encoded = uint8ToBase64(att.data);
        const part =
          `\r\n--${boundary}\r\nContent-Type: ${att.contentType}; name="${att.filename}"\r\nContent-Disposition: attachment; filename="${att.filename}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${encoded}`;
        await writeAll(conn, enc.encode(part));
      }

      await writeAll(conn, enc.encode(`\r\n--${boundary}--\r\n\r\n.\r\n`));
    } else {
      await writeAll(conn, enc.encode(headers + html + '\r\n.\r\n'));
    }

    await readResponse();
    console.log(`[${FN_NAME}] email accepted by SMTP server (250) — to ${to}`);
    await send('QUIT', '221');
  } finally {
    try {
      conn.close();
    } catch {
      /* ignore */
    }
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildEmail(p: {
  name: string;
  role: string;
  documentName: string;
  signingUrl: string;
  accessCode: string;
  senderName?: string;
  attachments?: { file_name: string; mime_type: string; file_size: number }[];
}): { subject: string; html: string } {
  const isCounter = p.role === 'countersigner';
  const verb = isCounter ? 'countersign' : 'sign';
  const subject = `Action required: Please ${verb} ${p.documentName}`;
  const senderLine = p.senderName ? ` on behalf of ${escapeHtml(p.senderName)}` : '';

  let attachmentsSection = '';
  if (p.attachments && p.attachments.length > 0) {
    const items = p.attachments
      .map((a) => {
        const sizeKB = a.file_size / 1024;
        const sizeStr =
          sizeKB > 1024 ? `${(sizeKB / 1024).toFixed(1)} MB` : `${Math.round(sizeKB)} KB`;
        return `<div style="padding:6px 0;font-size:13px;color:#3a4250;">&#128206; ${escapeHtml(a.file_name)}<span style="color:#7a8597;margin-left:8px;">${sizeStr}</span></div>`;
      })
      .join('');
    attachmentsSection = `
      <div style="margin:18px 0 0;border-top:1px solid #e6e8ee;padding-top:14px;">
        <div style="font-size:13px;font-weight:600;color:#3a4250;margin-bottom:6px;">Attachments:</div>
        ${items}
      </div>`;
  }

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1b2330;">
    <div style="max-width:560px;margin:0 auto;padding:28px 20px;">
      <div style="background:#ffffff;border:1px solid #e6e8ee;border-radius:12px;overflow:hidden;">
        <div style="background:#0b3fb8;color:#fff;padding:20px 24px;">
          <div style="font-weight:700;font-size:18px;letter-spacing:.04em;">IUOVA SIGN</div>
          <div style="font-size:12px;opacity:.85;">Digital Execution Desk</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 14px;font-size:15px;">Hello ${escapeHtml(p.name)},</p>
          <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#3a4250;">
            ${isCounter
              ? 'This document requires your <strong>countersignature</strong> as the second party.'
              : 'Your document is ready for your signature.'}
          </p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">
            <strong>Document:</strong> ${escapeHtml(p.documentName)}${senderLine}
          </p>
          <div style="text-align:center;margin:22px 0;">
            <a href="${p.signingUrl}"
               style="display:inline-block;background:#0b3fb8;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 26px;border-radius:8px;">
              ${isCounter ? 'Countersign Document' : 'Sign Document'}
            </a>
          </div>
          <div style="background:#f4f6fb;border:1px dashed #c7cede;border-radius:8px;padding:14px 16px;margin:18px 0;text-align:center;">
            <div style="font-size:12px;color:#5a6678;margin-bottom:6px;">Your access code</div>
            <div style="font-size:20px;font-weight:700;letter-spacing:.18em;color:#0b3fb8;">${escapeHtml(p.accessCode)}</div>
          </div>
          ${attachmentsSection}
          <p style="margin:14px 0 0;font-size:12px;color:#7a8597;">
            This link is unique to you. If the button does not work, copy the access code above and open the
            signer portal in IUOVA SIGN.
          </p>
        </div>
        <div style="background:#f4f5f7;padding:16px 24px;font-size:11px;color:#8a93a3;border-top:1px solid #e6e8ee;">
          Regards,<br/>IUOVA SIGN &middot; Digital Execution Desk
        </div>
      </div>
    </div>
  </body>
</html>`;

  return { subject, html };
}

function buildCompletionEmail(p: {
  name: string;
  documentName: string;
  viewUrl: string;
}): { subject: string; html: string } {
  const subject = `Completed: ${p.documentName} has been signed by all recipients`;

  const html = `<!doctype html>
<html>
  <body style="margin:0;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#1b2330;">
    <div style="max-width:560px;margin:0 auto;padding:28px 20px;">
      <div style="background:#ffffff;border:1px solid #e6e8ee;border-radius:12px;overflow:hidden;">
        <div style="background:#0b3fb8;color:#fff;padding:20px 24px;">
          <div style="font-weight:700;font-size:18px;letter-spacing:.04em;">IUOVA SIGN</div>
          <div style="font-size:12px;opacity:.85;">Digital Execution Desk</div>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 14px;font-size:15px;">Hello ${escapeHtml(p.name)},</p>
          <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#3a4250;">
            Your document has been <strong>completed and signed by all recipients</strong>.
          </p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">
            <strong>Document:</strong> ${escapeHtml(p.documentName)}
          </p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;">
            A signed copy of the completed document is attached to this email. You can also view it
            online using the button below.
          </p>
          <div style="text-align:center;margin:22px 0;">
            <a href="${p.viewUrl}"
               style="display:inline-block;background:#0b3fb8;color:#fff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 26px;border-radius:8px;">
              View completed document
            </a>
          </div>
          <p style="margin:14px 0 0;font-size:12px;color:#7a8597;">
            The attached PDF is the final signed document and can be downloaded directly from your
            email client.
          </p>
        </div>
        <div style="background:#f4f5f7;padding:16px 24px;font-size:11px;color:#8a93a3;border-top:1px solid #e6e8ee;">
          Regards,<br/>IUOVA SIGN &middot; Digital Execution Desk
        </div>
      </div>
    </div>
  </body>
</html>`;

  return { subject, html };
}

const MAX_ATTACHMENT_SIZE = 10 * 1024 * 1024;

interface AttachmentFetchResult {
  parts: AttachmentPart[];
  ok: { file_name: string; mime_type: string; file_size: number }[];
  failed: { file_name: string; reason: string }[];
}

async function fetchAttachments(
  supabase: ReturnType<typeof createClient>,
  envelopeId: string,
  attachments: { storage_path: string; file_name: string; mime_type: string; file_size?: number }[],
): Promise<AttachmentFetchResult> {
  const parts: AttachmentPart[] = [];
  const ok: AttachmentFetchResult['ok'] = [];
  const failed: AttachmentFetchResult['failed'] = [];
  const scopePrefix = `${envelopeId}/attachments/`;

  for (const att of attachments) {
    if (!att.storage_path || !att.storage_path.startsWith(scopePrefix)) {
      failed.push({ file_name: att.file_name, reason: 'attachment does not belong to this envelope' });
      continue;
    }
    if (att.file_size && att.file_size > MAX_ATTACHMENT_SIZE) {
      failed.push({
        file_name: att.file_name,
        reason: `attachment exceeds the ${Math.round(MAX_ATTACHMENT_SIZE / 1024 / 1024)} MB size limit`,
      });
      continue;
    }
    const { data, error } = await supabase.storage
      .from('attachments')
      .download(att.storage_path);
    if (error || !data) {
      failed.push({ file_name: att.file_name, reason: 'file missing or unreadable in storage' });
      continue;
    }
    try {
      const bytes = await blobToUint8Array(data);
      parts.push({ filename: att.file_name, contentType: att.mime_type, data: bytes });
      ok.push({ file_name: att.file_name, mime_type: att.mime_type, file_size: att.file_size ?? 0 });
    } catch {
      failed.push({ file_name: att.file_name, reason: 'could not read attachment contents' });
    }
  }
  return { parts, ok, failed };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeadersFor(req) });
  }

  try {
    const body = await req.json().catch(() => ({}));

    // -------------------------------------------------------------------------
    // DIRECT SEND MODE — sends a real signing email via SMTP without requiring
    // envelopes / envelope_signers / envelope_attachments database tables.
    // Used while testing the email & signing flow before creating the tables.
    // -------------------------------------------------------------------------
    if (body?.directSend === true) {
      const to = typeof body?.to === 'string' ? body.to.trim() : '';
      const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : 'Signer';
      const role = body?.role === 'countersigner' ? 'countersigner' : 'signer';
      const documentName =
        typeof body?.documentName === 'string' && body.documentName.trim()
          ? body.documentName.trim()
          : 'Document';
      const signingUrl = typeof body?.signingUrl === 'string' ? body.signingUrl.trim() : '';
      const accessCode = typeof body?.accessCode === 'string' ? body.accessCode.trim() : '';
      const senderName = typeof body?.senderName === 'string' ? body.senderName.trim() : undefined;

      if (!to) {
        return new Response(JSON.stringify({ ok: false, error: 'Recipient email (to) is required' }), {
          status: 400,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }

      const appUrl = (
        getSecret('SIGN_APP_URL', 'APP_URL') ??
        req.headers.get('origin') ??
        ''
      ).replace(/\/$/, '');
      const resolvedUrl = signingUrl || `${appUrl}/sign/test`;

      const mail = buildEmail({
        name,
        role,
        documentName,
        signingUrl: resolvedUrl,
        accessCode: accessCode || '000000',
        senderName,
      });

      await sendSmtpMail(smtpConfig(), to, mail.subject, mail.html);

      return new Response(
        JSON.stringify({ ok: true, directSend: true, to }),
        { headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
      );
    }

    const envelopeId: string | undefined = body?.envelopeId;
    const recipientId: string | undefined = body?.recipientId;

    if (!envelopeId) {
      return new Response(JSON.stringify({ ok: false, error: 'envelopeId is required' }), {
        status: 400,
        headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );
    const signapp = supabase.schema('signapp');

    const { data: env, error: envErr } = await signapp
      .from('signapp_envelopes')
      .select('id, template_id, title, template_name, signer_name, signer_email, signing_token, access_code, status')
      .eq('id', envelopeId)
      .maybeSingle();

    if (envErr || !env) {
      console.error(`[${FN_NAME}] envelope query failed:`, envErr?.message ?? 'not found');
      return new Response(JSON.stringify({ ok: false, error: 'envelope not found' }), {
        status: 404,
        headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
      });
    }

    // COMPLETION MODE
    if (body?.completionMode) {
      const recipientIds: string[] = Array.isArray(body?.recipientIds)
        ? body.recipientIds.filter((x: unknown): x is string => typeof x === 'string' && x.length > 0)
        : [];
      const documentName: string =
        body?.documentName || env.title || env.template_name || 'Document';
      const signedPdfB64: string =
        typeof body?.signedPdf === 'string' ? body.signedPdf : '';

      if (recipientIds.length === 0) {
        return new Response(JSON.stringify({ ok: false, error: 'no recipients to notify' }), {
          status: 400,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }
      if (!signedPdfB64) {
        return new Response(JSON.stringify({ ok: false, error: 'signedPdf is required' }), {
          status: 400,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }

      let signedPdfBytes: Uint8Array;
      try {
        const bin = atob(signedPdfB64);
        signedPdfBytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) signedPdfBytes[i] = bin.charCodeAt(i);
      } catch {
        return new Response(JSON.stringify({ ok: false, error: 'invalid signedPdf payload' }), {
          status: 400,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }

      if (signedPdfBytes.length > MAX_ATTACHMENT_SIZE) {
        return new Response(
          JSON.stringify({
            ok: false,
            error: `signed PDF exceeds the ${Math.round(MAX_ATTACHMENT_SIZE / 1024 / 1024)} MB size limit`,
          }),
          { status: 413, headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
        );
      }

      const { error: pdfUpErr } = await supabase.storage
        .from('signed-pdf')
        .upload(`${envelopeId}/final.pdf`, signedPdfBytes, {
          contentType: 'application/pdf',
          upsert: true,
        });
      if (pdfUpErr) {
        return new Response(
          JSON.stringify({ ok: false, error: `storage upload failed: ${pdfUpErr.message}` }),
          { status: 500, headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
        );
      }

      const { data: signers, error: signersErr } = await signapp
        .from('signapp_envelope_signers')
        .select('id, signer_name, signer_email')
        .eq('envelope_id', envelopeId)
        .in('id', recipientIds);

      if (signersErr) {
        return new Response(JSON.stringify({ ok: false, error: 'recipient lookup failed' }), {
          status: 500,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }
      if (!signers || signers.length === 0) {
        return new Response(JSON.stringify({ ok: false, error: 'no matching recipients' }), {
          status: 404,
          headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
        });
      }

      const pdfFilename = `${(env.title ?? 'Document').replace(/[^\w\- ]/g, '')}.pdf`;
      const attachment: AttachmentPart = {
        filename: pdfFilename,
        contentType: 'application/pdf',
        data: signedPdfBytes,
      };

      const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
      const viewUrl = `${supabaseUrl}/functions/v1/serve-signed-pdf?token=${encodeURIComponent(env.signing_token ?? '')}`;

      const cfg = smtpConfig();
      let sentCount = 0;
      for (const s of signers) {
        if (!s.signer_email) continue;
        const mail = buildCompletionEmail({
          name: s.signer_name || 'Signer',
          documentName,
          viewUrl,
        });
        await sendSmtpMail(cfg, s.signer_email, mail.subject, mail.html, [attachment]);
        sentCount++;
      }

      return new Response(
        JSON.stringify({ ok: true, envelopeId, emailsSent: sentCount }),
        { headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
      );
    }

    // STANDARD / NEXT-RECIPIENT MODE
    let recipient: {
      id: string;
      signer_name: string | null;
      signer_email: string | null;
      role: string | null;
      signing_token: string | null;
      access_code: string | null;
    } | null = null;

    if (recipientId) {
      const { data, error } = await signapp
        .from('signapp_envelope_signers')
        .select('id, signer_name, signer_email, role, signing_token, access_code')
        .eq('id', recipientId)
        .eq('envelope_id', envelopeId)
        .maybeSingle();
      if (!error) recipient = data as typeof recipient;
    } else {
      const { data, error } = await signapp
        .from('signapp_envelope_signers')
        .select('id, signer_name, signer_email, role, signing_token, access_code')
        .eq('envelope_id', envelopeId)
        .in('status', ['active', 'pending', 'sent'])
        .order('order_idx', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (!error) recipient = data as typeof recipient;
    }

    const name = recipient?.signer_name ?? env.signer_name ?? 'Signer';
    const email = recipient?.signer_email ?? env.signer_email ?? '';
    const role = recipient?.role ?? 'signer';
    const signingToken = recipient?.signing_token ?? env.signing_token ?? '';
    const accessCode = recipient?.access_code ?? env.access_code ?? '';

    if (!email || !signingToken) {
      return new Response(
        JSON.stringify({ ok: false, error: 'recipient has no email or signing link' }),
        { status: 400, headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
      );
    }

    const { data: attRows, error: attErr } = await signapp
      .from('signapp_envelope_attachments')
      .select('storage_path, file_name, mime_type, file_size')
      .eq('envelope_id', envelopeId);

    if (attErr) {
      console.error(`[${FN_NAME}] attachment metadata query failed`, attErr);
    }

    const allAttachmentMeta = attRows ?? [];
    let attachmentParts: AttachmentPart[] | undefined;
    let attachmentOk: { file_name: string; mime_type: string; file_size: number }[] = [];
    const skippedAttachments: string[] = [];

    if (allAttachmentMeta.length > 0) {
      const fetched = await fetchAttachments(supabase, envelopeId, allAttachmentMeta);
      attachmentParts = fetched.parts.length > 0 ? fetched.parts : undefined;
      attachmentOk = fetched.ok;
      if (fetched.failed.length > 0) {
        skippedAttachments.push(...fetched.failed.map((f) => f.file_name));
      }
    }

    // Also attach the exact original template PDF (preserving logo, header,
    // yellow divider, fonts & footer) when the envelope uses an uploaded PDF.
    if (env.template_id) {
      try {
        const { data: tplRow } = await supabase
          .from('sign_app_templates')
          .select('file_path, file_name, file_extension, file_size')
          .eq('id', env.template_id)
          .maybeSingle();
        if (tplRow?.file_path && String(tplRow.file_extension ?? '').toLowerCase() === 'pdf') {
          const { data: tplBlob, error: tplErr } = await supabase.storage
            .from('templates pdf')
            .download(tplRow.file_path);
          if (!tplErr && tplBlob) {
            const tplBytes = await blobToUint8Array(tplBlob);
            if (tplBytes.length <= MAX_ATTACHMENT_SIZE) {
              const tplFilename = tplRow.file_name || `${env.template_name || 'Document'}.pdf`;
              attachmentParts = [
                { filename: tplFilename, contentType: 'application/pdf', data: tplBytes },
                ...(attachmentParts ?? []),
              ];
              attachmentOk = [
                {
                  file_name: tplFilename,
                  mime_type: 'application/pdf',
                  file_size: tplRow.file_size ?? tplBytes.length,
                },
                ...attachmentOk,
              ];
            }
          }
        }
      } catch (tplAttachErr) {
        console.error(`[${FN_NAME}] could not attach original template PDF:`, tplAttachErr);
      }
    }

    const appUrl = (
      getSecret('SIGN_APP_URL', 'APP_URL') ??
      req.headers.get('origin') ??
      ''
    ).replace(/\/$/, '');
    const signingUrl = `${appUrl}/sign/${signingToken}`;

    const mail = buildEmail({
      name,
      role,
      documentName: env.title ?? env.template_name ?? 'Document',
      signingUrl,
      accessCode,
      attachments: attachmentOk.length > 0 ? attachmentOk : undefined,
    });

    await sendSmtpMail(smtpConfig(), email, mail.subject, mail.html, attachmentParts);

    if (env.status === 'draft') {
      const { error: updErr } = await signapp.rpc('mark_envelope_sent', { p_id: env.id });
      if (updErr) {
        console.error(`[${FN_NAME}] mark_envelope_sent failed`, updErr);
        return new Response(
          JSON.stringify({ ok: false, error: 'email sent but status update failed' }),
          { status: 500, headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
        );
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        envelopeId: env.id,
        attachmentsAttached: attachmentParts?.length ?? 0,
        attachmentFailures: skippedAttachments.length,
        ...(skippedAttachments.length > 0 ? { skippedAttachments } : {}),
      }),
      { headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${FN_NAME}] ERROR:`, err);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { ...corsHeadersFor(req), 'Content-Type': 'application/json' },
    });
  }
});
