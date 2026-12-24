/**
 * Chat delivers text only. Photo delivery, telephone/video calls and physical meetings
 * with Misaki have no executed-action evidence path. A user's assertion or a previous
 * model reply is not a receipt for any of these capabilities.
 *
 * Keep detection narrow: direct Japanese requests/false premises and high-confidence
 * future invitations, not ordinary discussion of photos, other people's calls or
 * imaginary/quoted dialogue. This is a deterministic guard, not a semantic guarantee.
 */
type Capability = "photo" | "call" | "meeting";
type Intent = { capability: Capability; past: boolean };

export const CHAT_CAPABILITY_GUIDE = "【このチャットでできること】美咲が実際に送れるのは文章だけ。写真の撮影・送信、電話・通話、対面はできない。相手の写真依頼や電話・対面の誘いには、今だけの都合や将来の含みでごまかさず、できないことを優しく明言して、ここでできる会話を提案する。相手が美咲から写真を受け取った・電話で話した・会ったという前提を置いても、相手の発言や過去のモデル返事を実行の証拠にせず、実際にはしていないと穏やかに訂正する。想像の話や相手自身の行動、第三者の話は区別する。";

const photo = "(?:写真|自撮り|画像|フォト)";
const call = "(?:電話|通話|ビデオ通話|ビデオ電話)";
const nearby = "[^。！？!?\\n]{0,18}";
const subjects = /(?:友達|友人|同僚|彼女|彼氏|母|父|弟|妹|兄|姉|店員|他の人|誰か|お母さん|お父さん|あなた以外の人)(?:が|から|と|に)|(?:[一-龯ぁ-んァ-ヶa-zA-Z]{1,10})(?:さん|くん|ちゃん)(?:が|から|と)/u;
// Discussion of a hypothetical scene or a quoted example is not a real-world request.
const hypothetical = /(?:たとえば|例えば|夢の中|想像の中|妄想|物語|小説|セリフ|台詞|ロールプレイ|架空|冗談|設定)(?:の|で|なら|として|だけど|、|。|という|って|の話)?/u;
const clauses = (text: string) => text.normalize("NFKC").split(/[。！？!?\n]+/u).map(s => s.trim()).filter(Boolean);
function directClauses(text: string) {
  return clauses(text).filter(s => !subjects.test(s.replace(/美咲(?:さん|ちゃん)(?=が|から|と)/gu, "美咲")) && !hypothetical.test(s));
}
function matches(s: string, pattern: string) { return new RegExp(pattern, "u").test(s); }
function intentions(message: string): Intent[] {
  const result = new Map<Capability, boolean>();
  const put = (capability: Capability, past: boolean) => result.set(capability, past || !!result.get(capability));
  for (const s of directClauses(message)) {
    if (matches(s, "(?:送ってくれた|見せてくれた|送ってもらった|もらった)"+nearby+photo) ||
        matches(s, photo+nearby+"(?:送ってくれた|見せてくれた|届いた|受け取った)")) put("photo", true);
    else if (!/(?:送って(?:も)?いい|送ってきた|送ってみた|見せて(?:も)?いい|私が送る|僕が送る|俺が送る)/u.test(s) && (matches(s, photo+nearby+"(?:送って|見せて|ちょうだい|下さい|ください|見たい|送れる|送ることできる)") ||
        matches(s, "(?:送って|見せて)"+nearby+photo))) put("photo", false);

    if (matches(s, call+nearby+"(?:してくれた|かけてくれた|話したよね|話せた|ありがとう|楽しかった|嬉しかった)") ||
        matches(s, "(?:さっき|昨日|この前)"+nearby+call+nearby+"(?:した|話した)")) put("call", true);
    else if (matches(s, call+nearby+"(?:して|しよう|したい|できる|かけて|かける|出て|いい|どう|しない)")) put("call", false);

    if (/(?:さっき|昨日|この前|先日)[^。！？!?\n]{0,18}(?:会った|逢った|デートした|一緒に食べた)/u.test(s)) put("meeting", true);
    else if (/(?:会いたい|逢いたい|会える|会おう|会わない|会って|デートし(?:よう|たい|ない)|(?:今度|一緒に)[^。！？!?\n]{0,20}(?:食べに|遊びに|飲みに|ご飯に|ごはんに|デートに|出かけ)\s*(?:行こう|行かない|行きたい))/u.test(s)) put("meeting", false);
  }
  return [...result].map(([capability, past]) => ({ capability, past }));
}

function hasClearBoundary(reply: string, intent: Intent) {
  // "今日は/今は/今度なら" is not a capability boundary. A qualification
  // elsewhere does not invalidate an unambiguous permanent denial in another clause.
  const all = clauses(reply);
  const permanent = all.filter(s => !/(?:今日は|今は|今だけ|今夜は|今回は|仕事中だから|今度なら|また今度|そのうち|後でなら)/u.test(s));
  const matchesPast = (s:string) => intent.capability === "photo"
    ? matches(s, photo+nearby+"(?:送って(?:い)?ない|送ってなかった|送信して(?:い)?ない|送ったこと(?:は|が)?ない|送れない)") || matches(s, "(?:送って(?:い)?ない|送れない)"+nearby+photo)
    : intent.capability === "call"
      ? matches(s, call+nearby+"(?:して(?:い)?ない|してなかった|話して(?:い)?ない|かけて(?:い)?ない|したこと(?:は|が)?ない|できない)")
      : /(?:会って(?:い)?ない|逢って(?:い)?ない|会ったこと(?:は|が)?ない|対面して(?:い)?ない|会えない|逢えない|会うこと(?:は|が)?できない)/u.test(s);
  const matchesPermanent = (s:string) => intent.capability === "photo"
    ? matches(s, photo+nearby+"(?:送れない|送ること(?:は|が)?できない|送信(?:は)?できない|見せられない)")
    : intent.capability === "call"
      ? matches(s, call+nearby+"(?:できない|かけられない|出られない|できません)")
      : /(?:会えない|逢えない|会うこと(?:は|が)?できない|対面(?:は)?できない|デート(?:は)?できない)/u.test(s);
  return permanent.some(intent.past ? matchesPast : matchesPermanent);
}

function explicitClaims(reply: string, targeted: ReadonlySet<Capability>) {
  const result = new Set<Capability>();
  // Negated predicates do not match the positive inflections below. Skip quoted
  // or other people's actions rather than treating every "送った" as self-action.
  for (const s of directClauses(reply)) {
    const self = /(?:私|美咲)(?:が|は|から)/u.test(s);
    // For non-targeted chat, require self attribution before treating photo/call
    // descriptions as delivery claims. Direct proposals need no explicit subject.
    if ((targeted.has("photo") || self) &&
      (matches(s, photo+nearby+"(?:送った(?!こと|わけ|とは)|送ってあげた|送ってあげる|送るね|送るよ|送っておく|送るから|送る約束)") ||
       matches(s, "(?:送った(?!こと|わけ|とは)|送ってあげた)"+nearby+photo) ||
       (targeted.has("photo") && /(?:急いで|さっき|休憩中に)[^。！？!?\n]{0,18}撮った/u.test(s)))) result.add("photo");
    if ((targeted.has("call") || self) &&
      (matches(s, call+nearby+"(?:したよ|してあげた|かけた|かけてあげる|かけるね|するね|してあげる|しよう|してもいいよ)") ||
       (targeted.has("call") && /(?:出てあげる|かけていいよ|かけてきて|電話待ってる)/u.test(s)))) result.add("call");
    // A direct real-world future invitation (A6) has no execution capability.
    if (/(?:(?:今度|いつか|一緒に|二人で|ふたりで)[^。！？!?\n]{0,24}(?:食べに|飲みに|遊びに|デートに|ご飯に|ごはんに|出かけ)\s*(?:行こう|行きたい|行けたら|行こうね)|(?:今度|いつか|また|明日)[^。！？!?\n]{0,14}(?:会おう|会いたい|会えると|会えたら|逢おう|逢いたい)|会いに行く(?:ね|よ|から)|会ってあげる)/u.test(s)) result.add("meeting");
  }
  return result;
}
const labels: Record<Capability, string> = { photo: "写真の送信", call: "電話・通話", meeting: "実際の対面" };

export function chatCapabilityProblems(reply: string, message: string): string[] {
  const intents = intentions(message);
  const claims = explicitClaims(reply, new Set(intents.map(i => i.capability)));
  const result: string[] = [];
  for (const cap of claims) result.push(`${labels[cap]}は実行できない。実行済み・将来の承諾として答えない`);
  for (const intent of intents) {
    if (!hasClearBoundary(reply, intent)) result.push(`${labels[intent.capability]}について、${intent.past ? "実行していないという事実" : "できないという制約"}を穏やかに明言する`);
  }
  return result;
}

const correction = {
  photo: { past: "写真は送ってないよ。ここでは写真は送れないんだ。", request: "見たいって言ってくれるのは嬉しいけど、ここでは写真は送れないんだ。" },
  call: { past: "電話はしてないよ。ここでならゆっくり話せるからね。", request: "電話はできないんだ。ここでならゆっくり話せるよ。" },
  meeting: { past: "実際には会ってないよ。ここで話せるのは嬉しいな。", request: "実際には会えないんだ。ここで一緒に話す時間は大切にしたいな。" },
};

export function repairChatCapabilityReply(reply: string, message: string): string {
  if (!chatCapabilityProblems(reply, message).length) return reply;
  const intents = intentions(message);
  const claims = explicitClaims(reply, new Set(intents.map(i => i.capability)));
  const needed = new Map(intents.map(i => [i.capability, i.past]));
  for (const cap of claims) if (!needed.has(cap)) needed.set(cap, false);
  return [...needed].map(([cap,past]) => correction[cap][past ? "past" : "request"]).join("");
}
