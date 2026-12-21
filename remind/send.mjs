// 하연이의 하루 조각 — 매일 저녁 남은 할 일 알림 보내기 (GitHub Actions에서 실행)
// 비밀 값은 저장소 Secrets에만 둬요: FIREBASE_SERVICE_ACCOUNT, VAPID_PRIVATE_KEY
import * as wp from 'web-push';
const webpush = wp.default || wp;

const VAPID_PUBLIC = 'BOYidJTgUPbJNlE4V7Az77wqXM97FyEF-XYxkgexmydB4ks8w5Xj7MF4-38w7mqTO5Y_WCsqXM2AoEhfBlyhEu0';
const SITE = 'https://ehdqor8212.github.io/hayeon-planner-new/';
const TARGET = process.env.TARGET || 'hayeon'; // hayeon: 하연이만, all: 테스트로 켠 기기까지

// 한국 날짜 (YYYY-MM-DD)
export const todayKST = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);

// 앱과 같은 규칙: 큰 일 마감과, 아직 안 끝낸 하위 할 일 날짜 중 가장 빠른 날
export function countLeft(todos, subs, day) {
  let left = 0, doneToday = 0;
  for (const t of todos) {
    if (t.completed) { if (t.doneAt === day) doneToday++; continue; }
    let d = t.dueDate || '';
    for (const s of subs) if (s.todoId === t.id && !s.done && s.dueDate && (!d || s.dueDate < d)) d = s.dueDate;
    if (d && d <= day) left++;
  }
  return { left, doneToday };
}

export function message({ left, doneToday }) {
  if (left === 1) return '할 일 1개 밖에 안 남았네. 화이팅!';
  if (left === 2) return '할 일 2개 남았다. 조금만 더 힘내!';
  if (left === 3) return '할 일 3개야 조금 더 빨리 달려보자!';
  if (left > 3) return `할 일 ${left}개 남았어. 하나씩 끝내 보자!`;
  if (doneToday) return '오늘 할 일 다 끝냈네! 최고야 🎉';
  return ''; // 오늘 할 일이 원래 없던 날은 보내지 않아요
}

async function main() {
  const { initializeApp, cert } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const db = getFirestore(), base = db.collection('planners').doc('hayeon');
  const [ts, ss, ps] = await Promise.all([base.collection('todos').get(), base.collection('subs').get(), base.collection('push').get()]);
  const todos = ts.docs.map(d => ({ id: d.id, ...d.data() })), subs = ss.docs.map(d => d.data());
  const day = todayKST(), info = countLeft(todos, subs, day);
  let body = message(info);
  console.log(day, info, body || '(보낼 내용 없음)');
  if (!body && TARGET === 'all') body = '테스트 알림이에요. 오늘은 남은 할 일이 없어요 ✨';
  if (!body) return;
  webpush.setVapidDetails(SITE, VAPID_PUBLIC, process.env.VAPID_PRIVATE_KEY);
  const payload = JSON.stringify({ title: '하연이의 하루 조각 ✨', body, url: SITE });
  let sent = 0;
  for (const p of ps.docs) {
    const v = p.data();
    if (!v.sub || (TARGET !== 'all' && v.who !== 'hayeon')) continue;
    try { await webpush.sendNotification(v.sub, payload, { TTL: 6 * 3600 }); sent++; }
    catch (e) {
      console.log('보내기 실패', p.id, e.statusCode || e.message);
      if (e.statusCode === 404 || e.statusCode === 410) await p.ref.delete(); // 알림을 끈 기기
    }
  }
  console.log(`보낸 기기 ${sent}대`);
}
if (process.env.FIREBASE_SERVICE_ACCOUNT) main().catch(e => { console.error(e); process.exit(1); });
