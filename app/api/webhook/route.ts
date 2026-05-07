import { NextRequest, NextResponse } from "next/server";
import * as crypto from "crypto";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// ============================================================
// 型定義
// ============================================================
type LineMessage =
  | { type: "text"; text: string }
  | { type: "text"; text: string; quickReply: { items: QuickReplyItem[] } };

type QuickReplyItem = {
  type: "action";
  action: { type: "message"; label: string; text: string };
};

type Session = {
  user_id: string;
  step: number;
  score_starter: number;
  score_user: number;
  score_seller: number;
  score_leader: number;
  bot_status: string;
  shindan_done: boolean;
  result_type: string;
};

// ============================================================
// ユーティリティ
// ============================================================
function cleanEnv(key: string): string {
  let val = process.env[key] ?? "";
  while (val.length > 0 && val.charCodeAt(0) === 65279) val = val.slice(1);
  return val.trim();
}

function verifySignature(body: string, signature: string): boolean {
  const secret = cleanEnv("LINE_CHANNEL_SECRET");
  const hash = crypto
    .createHmac("sha256", secret)
    .update(body)
    .digest("base64");
  return hash === signature;
}

function quickReply(
  text: string,
  items: { label: string; text: string }[]
): LineMessage {
  return {
    type: "text",
    text,
    quickReply: {
      items: items.map((i) => ({
        type: "action",
        action: { type: "message", label: i.label, text: i.text },
      })),
    },
  };
}

async function reply(token: string, messages: LineMessage[]): Promise<void> {
  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cleanEnv("LINE_CHANNEL_ACCESS_TOKEN")}`,
    },
    body: JSON.stringify({ replyToken: token, messages }),
  });
  console.log("[reply] status:", res.status, await res.text());
}

// ============================================================
// Supabase セッション管理
// ============================================================
const DEFAULT_SESSION: Omit<Session, "user_id"> = {
  step: 0,
  score_starter: 0,
  score_user: 0,
  score_seller: 0,
  score_leader: 0,
  bot_status: "active",
  shindan_done: false,
  result_type: "",
};

async function getSession(userId: string): Promise<Session> {
  const { data } = await supabaseAdmin
    .from("line_sessions")
    .select("*")
    .eq("user_id", userId)
    .single();

  if (!data) {
    const newSession = { user_id: userId, ...DEFAULT_SESSION };
    await supabaseAdmin.from("line_sessions").insert(newSession);
    return newSession;
  }
  return data as Session;
}

async function saveSession(
  userId: string,
  updates: Partial<Session>
): Promise<void> {
  await supabaseAdmin
    .from("line_sessions")
    .upsert({ user_id: userId, ...updates });
}

// ============================================================
// メッセージ定数
// ============================================================
const MSG = {
  WELCOME: `🤝 BRINGERパートナープログラムへようこそ！

お友だち追加、ありがとうございます！

BRINGERは「AIを、中小企業の現場に。」をテーマに、
中小企業診断士の皆さまと共に
クライアント企業のAI活用を支援しています。

📋 あなたのコンサルスタイルに合った
パートナーシップの形を一緒に見つけましょう！`,

  INTRO: `5つの質問に答えるだけで
あなたにぴったりのパートナースタイルが
わかります😊

準備ができたら「診断スタート」を押してください👇`,

  Q: [
    null,
    {
      text: "Q1／5\nAIツールを今どのくらい活用していますか？\n\nA ほとんど使っていない（これから始めたい）\nB 個人業務に少し使っている\nC 日常業務でしっかり活用している\nD クライアント支援にも活用している",
      choices: [
        { label: "A ほとんど使っていない", text: "A" },
        { label: "B 個人業務に少し", text: "B" },
        { label: "C 日常業務で活用", text: "C" },
        { label: "D クライアント支援も", text: "D" },
      ],
    },
    {
      text: "Q2／5\nクライアントからAIについて相談を受けることはありますか？\n\nA まだあまりない\nB たまに聞かれることがある\nC 最近よく相談される\nD AI・DX支援が主な業務になっている",
      choices: [
        { label: "A まだあまりない", text: "A" },
        { label: "B たまにある", text: "B" },
        { label: "C よく相談される", text: "C" },
        { label: "D DX支援が主な業務", text: "D" },
      ],
    },
    {
      text: "Q3／5\nパートナーとしてL-Flowをどう活用したいですか？\n\nA まず自分で使って理解を深めたい\nB 興味のあるクライアントに紹介してみたい\nC 提案メニューに組み込んで積極的に販売したい\nD 複数クライアントへ一括展開したい",
      choices: [
        { label: "A まず自分で体験", text: "A" },
        { label: "B 興味ある先に紹介", text: "B" },
        { label: "C 積極的に販売", text: "C" },
        { label: "D 複数に一括展開", text: "D" },
      ],
    },
    {
      text: "Q4／5\n今のコンサル業務で一番力を入れていることは？\n\nA 専門知識の深化・資格活用\nB 業務改善・効率化支援\nC 新規事業・収益化支援\nD デジタル化・DX推進支援",
      choices: [
        { label: "A 専門知識・資格活用", text: "A" },
        { label: "B 業務改善・効率化", text: "B" },
        { label: "C 新規事業・収益化", text: "C" },
        { label: "D DX推進支援", text: "D" },
      ],
    },
    {
      text: "Q5／5\nパートナー活動を通じて実現したいことは？\n\nA AI・デジタルツールの知見を広げたい\nB クライアントへの提案の幅を広げたい\nC 新たな収益柱をつくりたい\nD 中小企業のDX推進のリーダーになりたい",
      choices: [
        { label: "A AI知見を広げたい", text: "A" },
        { label: "B 提案の幅を広げたい", text: "B" },
        { label: "C 収益柱をつくりたい", text: "C" },
        { label: "D DXリーダーになりたい", text: "D" },
      ],
    },
  ],

  RESULT: {
    A: `📊 診断結果｜AI探求タイプ

AIへの関心はあるけれど、まだ本格活用はこれから。
そんなあなたこそ、BRINGERパートナーとして
一緒に成長できます！

まずL-Flowを自分のコンサル活動に取り入れ、
AIの可能性を体感することから始めましょう。

🎯 おすすめのはじめ方
・L-Flowをご自身のLINEで体験
・フレラボのAI学習コンテンツで知見を深める
・まずは1社に試験的にご提案

✅ パートナー詳細・申込みはこちら
[URL]`,

    B: `⚡ 診断結果｜AI活用タイプ

すでにAIを業務に取り入れているあなたは
パートナーとして大きな強みがあります！

クライアントへの提案にL-Flowを加えることで、
コンサルの付加価値がさらに高まります。

🎯 おすすめのはじめ方
・L-Flowを提案ツールとして活用
・クライアントのAI活用支援メニューを設計
・効率化事例でクライアントを説得

✅ パートナー詳細・申込みはこちら
[URL]`,

    C: `🚀 診断結果｜AIパートナータイプ

クライアントへのAI提案に意欲的なあなたは
BRINGERの理想的なパートナー候補です！

L-Flowを武器に、クライアントの
LINE集客・ナーチャリングを支援する
ビジネスを一緒に構築しましょう。

🎯 おすすめのはじめ方
・パートナー契約を結んでL-Flowを入手
・提案書テンプレートでクライアントへ提案
・成功事例を積み上げて横展開

✅ パートナー詳細・申込みはこちら
[URL]`,

    D: `🌏 診断結果｜DXリーダータイプ

DX推進を軸にするあなたには
L-Flowの複数展開が最もフィットします！

複数クライアントにL-Flowを展開し、
中小企業のDX推進を牽引する
戦略的パートナーとしてご活躍ください。

🎯 おすすめのはじめ方
・戦略パートナーとして優先サポートを受ける
・複数クライアントへの一括提案を設計
・BRINGERとの共同営業で案件を拡大

✅ パートナー詳細・申込みはこちら
[URL]`,
  } as Record<string, string>,

  STOP: `配信を停止しました🙏\nまた気が向いたときは「START」と送ってください。\nいつでもお待ちしています😊`,
  PAUSE: `診断を一時停止しました⏸️\n進捗は保存されています。\n再開するときは「START」と送ってください！`,
  START_FRESH: `おかえりなさい！🎉\n最初から診断を始めましょう😊`,
  START_RESUME: `おかえりなさい！🎉\n続きから再開しますね😊`,
  STOPPED: `現在、配信を停止中です🙏\n再開するには「START」と送ってください。`,
  PAUSED: `現在、一時停止中です⏸️\n再開するには「START」と送ってください。`,
  BUTTON_ONLY: `ボタンで選んでください👇\nテキスト入力は受け付けていません。`,
  DONE: `✅ 診断は完了しています。\n結果を再確認したい場合はお気軽にご連絡ください😊`,
};

// ============================================================
// スコア加算
// ============================================================
function addScore(
  s: Session,
  answer: string,
  q: number
): Partial<Session> {
  const map: Record<number, Record<string, Partial<Session>>> = {
    1: {
      A: { score_starter: s.score_starter + 2 },
      B: { score_starter: s.score_starter + 1, score_user: s.score_user + 1 },
      C: { score_user: s.score_user + 2 },
      D: { score_seller: s.score_seller + 1, score_leader: s.score_leader + 1 },
    },
    2: {
      A: { score_starter: s.score_starter + 2 },
      B: { score_starter: s.score_starter + 1, score_user: s.score_user + 1 },
      C: { score_seller: s.score_seller + 2 },
      D: { score_leader: s.score_leader + 2 },
    },
    3: {
      A: { score_starter: s.score_starter + 2 },
      B: { score_user: s.score_user + 1, score_seller: s.score_seller + 1 },
      C: { score_seller: s.score_seller + 2 },
      D: { score_leader: s.score_leader + 2 },
    },
    4: {
      A: { score_starter: s.score_starter + 1, score_user: s.score_user + 1 },
      B: { score_user: s.score_user + 2 },
      C: { score_seller: s.score_seller + 2 },
      D: { score_leader: s.score_leader + 2 },
    },
    5: {
      A: { score_starter: s.score_starter + 2 },
      B: { score_user: s.score_user + 1, score_seller: s.score_seller + 1 },
      C: { score_seller: s.score_seller + 2 },
      D: { score_leader: s.score_leader + 2 },
    },
  };
  return map[q]?.[answer] ?? {};
}

// ============================================================
// タイプ判定（同点時: starter > user > seller > leader）
// ============================================================
function determineType(s: Session): string {
  const scores = [
    { type: "A", score: s.score_starter },
    { type: "B", score: s.score_user },
    { type: "C", score: s.score_seller },
    { type: "D", score: s.score_leader },
  ];
  return scores.reduce((max, cur) =>
    cur.score > max.score ? cur : max
  ).type;
}

// ============================================================
// メインハンドラー
// ============================================================
export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const signature = req.headers.get("x-line-signature") ?? "";

    if (!verifySignature(body, signature)) {
      console.warn("[webhook] 署名検証失敗");
    }

    const { events = [] } = JSON.parse(body);

    // LINE検証リクエスト
    if (events.length === 0) return NextResponse.json({ ok: true });

    for (const event of events) {
      const replyToken = event.replyToken as string;
      const userId = event.source?.userId as string;
      if (!userId) continue;

      // ── 友だち追加 ──────────────────────────────
      if (event.type === "follow") {
        await saveSession(userId, { ...DEFAULT_SESSION, bot_status: "active" });
        await reply(replyToken, [
          { type: "text", text: MSG.WELCOME },
          quickReply(MSG.INTRO, [
            { label: "診断スタート →", text: "診断スタート" },
          ]),
        ]);
        continue;
      }

      // テキスト以外は無視
      if (event.type !== "message" || event.message?.type !== "text") continue;

      const raw = (event.message.text as string).trim();
      const upper = raw.toUpperCase();

      // ── STOP / PAUSE / START（最優先） ──────────
      if (upper === "STOP") {
        await saveSession(userId, { bot_status: "stopped" });
        await reply(replyToken, [{ type: "text", text: MSG.STOP }]);
        continue;
      }

      if (upper === "PAUSE") {
        await saveSession(userId, { bot_status: "paused" });
        await reply(replyToken, [{ type: "text", text: MSG.PAUSE }]);
        continue;
      }

      if (upper === "START") {
        const s = await getSession(userId);
        if (s.bot_status === "stopped") {
          await saveSession(userId, { ...DEFAULT_SESSION, bot_status: "active" });
          await reply(replyToken, [
            { type: "text", text: MSG.START_FRESH },
            quickReply(MSG.INTRO, [
              { label: "診断スタート →", text: "診断スタート" },
            ]),
          ]);
        } else if (s.bot_status === "paused") {
          await saveSession(userId, { bot_status: "active" });
          const q = MSG.Q[s.step];
          const messages: LineMessage[] = [{ type: "text", text: MSG.START_RESUME }];
          if (q) messages.push(quickReply(q.text, q.choices));
          await reply(replyToken, messages);
        } else {
          await reply(replyToken, [
            quickReply(MSG.INTRO, [
              { label: "診断スタート →", text: "診断スタート" },
            ]),
          ]);
        }
        continue;
      }

      // ── セッション取得 ───────────────────────────
      const session = await getSession(userId);

      // stopped / paused のガード
      if (session.bot_status === "stopped") {
        await reply(replyToken, [{ type: "text", text: MSG.STOPPED }]);
        continue;
      }
      if (session.bot_status === "paused") {
        await reply(replyToken, [{ type: "text", text: MSG.PAUSED }]);
        continue;
      }

      // 診断済みガード
      if (session.shindan_done) {
        await reply(replyToken, [{ type: "text", text: MSG.DONE }]);
        continue;
      }

      // ── 診断スタート（step=0） ───────────────────
      if (raw === "診断スタート" && session.step === 0) {
        await saveSession(userId, { step: 1 });
        const q = MSG.Q[1]!;
        await reply(replyToken, [quickReply(q.text, q.choices)]);
        continue;
      }

      // step=0 でスタート未押し
      if (session.step === 0) {
        await reply(replyToken, [
          quickReply(MSG.INTRO, [
            { label: "診断スタート →", text: "診断スタート" },
          ]),
        ]);
        continue;
      }

      // ── Q1〜Q5 回答処理（step 1-5） ─────────────
      if (session.step >= 1 && session.step <= 5) {
        if (!["A", "B", "C", "D"].includes(upper)) {
          const q = MSG.Q[session.step]!;
          await reply(replyToken, [
            { type: "text", text: MSG.BUTTON_ONLY },
            quickReply(q.text, q.choices),
          ]);
          continue;
        }

        const scoreUpdates = addScore(session, upper, session.step);
        const updated = { ...session, ...scoreUpdates };
        const nextStep = session.step + 1;

        if (nextStep <= 5) {
          // 次の質問へ
          await saveSession(userId, { ...scoreUpdates, step: nextStep });
          const q = MSG.Q[nextStep]!;
          await reply(replyToken, [quickReply(q.text, q.choices)]);
        } else {
          // Q5完了 → タイプ判定 → 結果送信
          const resultType = determineType(updated);
          await saveSession(userId, {
            ...scoreUpdates,
            step: 6,
            shindan_done: true,
            result_type: resultType,
          });
          await reply(replyToken, [
            { type: "text", text: MSG.RESULT[resultType] },
          ]);
        }
        continue;
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[webhook] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ status: "L-Flow Webhook is running" });
}
