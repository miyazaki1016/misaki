const chats = [
  ["帰り道に川沿いを歩いたら、夕方の空が薄い紫になっていて、足を止めてしばらく眺めてた。", "そういう色の空、気づいたときだけ見られるのがいいね。川にも色が映ってた？"],
  ["駅前の本屋で旅行のエッセイを見つけて、知らない町の朝ごはんの話が面白くてつい読み込んだよ。", "旅先の朝ごはんって、その町で暮らす気分を少し味わえていいよね。"],
  ["冬用のマグカップを探してる。棚に入るサイズで、取っ手が大きくて洗いやすいやつがいいな。", "毎日使うものだし、持ちやすいのは大事だね。落ち着いた色なら棚にも合いそう。"],
  ["この前教えてもらった曲、夜になってから聴いたよ。最初のピアノが静かで、思ってたより好きだった。", "聴いてくれたんだ。夜の静かな部屋で聴くと、ピアノの音が残る感じがするよね。"],
  ["家でスープを作ったら、野菜を切るのに思ったより時間がかかった。でも翌日も食べられるから助かる。", "翌日の分があると気が楽だよね。温め直したスープって味が馴染んでおいしいこともあるし。"],
  ["図書館で返す本を持っていったついでに、昔の町の写真が載ってる本を借りた。駅前が全然違って面白い。", "知ってる場所なのに、見たことのない景色が載ってると見入っちゃうね。"],
  ["雨上がりに近所を歩いたら、いつも通る花壇がきれいだった。写真を撮って帰ろうか少し迷ったよ。", "雨上がりの花壇は色がはっきりして見えるね。そのまま目に残しておくのもいいな。"],
  ["部屋の照明を少し暗くして、久しぶりに映画を一本見たよ。途中でスマホを見ずに最後まで楽しめた。", "ゆっくり一本に集中できたの、いい夜だったね。終わってからもしばらく余韻が残りそう。"],
  ["朝コーヒーを淹れたら、前に買った豆より少し酸味が強くて驚いた。お菓子と一緒だと印象が変わったよ。", "合わせるものでも味が変わるんだね。甘みがあると、その酸味がちょうどよく感じそう。"],
  ["古いノートを片づけてたら、昔書いた読みたい本のリストが出てきた。今見ても気になる題名が多いよ。", "前の自分から本を勧めてもらったみたいだね。今ならどれから読もうか迷うね。"],
] as const;

const memories = [
  "川沿いの散歩が好き", "夕方の空を眺めることがある", "旅行記が好き", "地元の昔の写真に興味がある",
  "音楽は静かなピアノ曲が好み", "冬は取っ手の大きいマグカップを使いたい", "図書館で紙の本を借りることがある",
  "家で野菜スープを作ることがある", "料理は翌日の分も作ると楽だと感じている", "珈琲と焼き菓子を楽しむ",
  "酸味の強いコーヒーは甘いものと一緒に飲むことがある", "夜に家で映画を見ることがある", "映画は途中でスマホを見ずに観たい",
  "ノートに読みたい本を書く習慣がある", "駅前の本屋に立ち寄ることがある", "雨上がりの花壇が好き",
  "旅先の朝食に興味がある", "古い絵葉書の写真が好き", "秋の並木道を散歩するのが好き", "家では暖色の照明が落ち着く",
  "文房具はシンプルなものを選ぶ", "地図を見るのが好き", "休日に読書することがある", "焼き菓子ならフィナンシェが好き",
  "海辺の風景写真が好き", "食器は洗いやすさを重視する", "静かな時間を大事にする", "外出先で小さな本屋を見ると寄りたくなる",
  "写真を撮らずに景色を楽しむこともある", "新しい音楽は家でゆっくり聴くことが多い",
] as const;

export function expandGroqVoiceFixture(history: readonly string[], memory: string): { history: readonly string[]; memory: string } {
  const prior = Array.from({ length: 30 - history.length / 2 }, (_, index) => chats[index % chats.length]).flat();
  const anchorMemories = memory === "なし" ? [] : memory.split("\n");
  return {
    history: [...history, ...prior],
    memory: [...memories.slice(0, 30 - anchorMemories.length), ...anchorMemories].map(text => `・${text}`).join("\n"),
  };
}

/** Keep the scenario evidence and latest six exchanges. Remove only exact, older pairs. */
export function deduplicateGroqVoiceHistory(
  history: readonly string[],
  protectedPrefix: number,
): readonly string[] {
  const recentStart = Math.max(protectedPrefix, history.length - 12);
  const kept: string[][] = [];
  const seen = new Set<string>();
  for (let end = history.length; end > protectedPrefix; end -= 2) {
    const start = end - 2;
    const exchange = history.slice(start, end);
    const key = JSON.stringify(exchange);
    if (start >= recentStart || !seen.has(key)) kept.push(exchange);
    seen.add(key);
  }
  return [...history.slice(0, protectedPrefix), ...kept.reverse().flat()];
}
