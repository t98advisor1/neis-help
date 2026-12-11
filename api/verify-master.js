// api/verify-master.js — Vercel 환경변수(MASTER_APPROVAL_PIN / MASTER_PIN / ADMIN_PIN) 기반 마스터키 검증 API
// Vercel Serverless Function (Node.js ESM)
//
// 비밀번호는 Vercel 환경변수에만 둡니다. 코드에는 어떤 비밀번호도 적지 않습니다.
// 인증에 성공하면 서명된 관리자 토큰(adminToken)을 돌려주고, 관리자 기능(/api/sheet-sync)은
// 이 토큰이 있어야만 동작합니다. 서명 키는 ADMIN_TOKEN_SECRET(없으면 마스터 비밀번호)입니다.
import { createHmac, timingSafeEqual } from 'crypto';

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 관리자 토큰 유효시간 12시간

function getMasterPin() {
  return String(process.env.MASTER_APPROVAL_PIN || process.env.MASTER_PIN || process.env.ADMIN_PIN || '').trim();
}

function getTokenSecret() {
  return String(process.env.ADMIN_TOKEN_SECRET || '').trim() || getMasterPin();
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}

function issueAdminToken(secret) {
  const exp = Date.now() + TOKEN_TTL_MS;
  const body = 'v1.' + exp;
  const sig = createHmac('sha256', secret).update(body).digest('hex');
  return { token: body + '.' + sig, exp };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  // 비밀번호가 주소창·접속 기록에 남지 않도록 POST 만 받습니다.
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'POST 로만 인증할 수 있습니다.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const cleanPin = String((body && body.pin) || '').trim();

  if (!cleanPin) {
    return res.status(400).json({ ok: false, error: '관리자 마스터 비밀번호를 입력해 주세요.' });
  }

  const envMasterPin = getMasterPin();
  if (!envMasterPin) {
    return res.status(503).json({
      ok: false,
      error: '서버에 관리자 비밀번호가 설정되어 있지 않습니다. Vercel 환경변수 MASTER_APPROVAL_PIN 을 먼저 설정해 주세요.'
    });
  }

  if (!safeEqual(cleanPin, envMasterPin)) {
    return res.status(401).json({ ok: false, error: '관리자 마스터 비밀번호가 올바르지 않습니다.' });
  }

  const { token, exp } = issueAdminToken(getTokenSecret());
  const now = new Date();
  return res.status(200).json({
    ok: true,
    role: 'admin',
    school: '신천고등학교 · 관리자 인증',
    email: 'admin@sch.hs.kr',
    name: '관리자 선생님',
    authDate: now.toISOString(),
    expiresAt: new Date(exp).toISOString(),
    adminToken: token,
    message: '[인증 성공] 마스터 비밀번호 인증이 완료되었습니다. (관리자 권한 12시간 유지)'
  });
}
