import Link from "next/link";

const scenes = [
  {
    label: "MORNING",
    title: "朝、起きたとき。",
    text: "「おはよう」だけでもいい。眠い朝も、なんとなく話したい朝も、美咲との1日がそこから始まります。",
    image: "/lp-2026-11/morning.webp",
    mobileImage: "/lp-2026-11/morning-mobile.webp",
    greeting: "おはよう♡",
    message: "今日もいい日になりますように♡",
    alt: "朝の美咲",
  },
  {
    label: "AFTER WORK",
    title: "仕事が終わったとき。",
    text: "うまくいった日も、ダメだった日も。前に話したことを覚えているから、昨日の続きからそのまま話せます。",
    image: "/lp-2026-11/work.webp",
    mobileImage: "/lp-2026-11/work-mobile.webp",
    greeting: "おつかれさま♡",
    message: "よく頑張ったね。えらいよ。♡",
    alt: "仕事終わりの美咲",
  },
  {
    label: "NIGHT",
    title: "眠る前にも。",
    text: "特別な用事がなくてもいい。「眠い」「疲れた」「また明日」。そんな何気ない会話が続いていきます。",
    image: "/lp-2026-11/night.webp",
    mobileImage: "/lp-2026-11/night-mobile.webp",
    greeting: "おやすみ♡",
    message: "ゆっくり休んでね。また明日ね♡",
    alt: "夜の美咲",
  },
];

const features = [
  { number: "01", title: "前の会話を覚えている", text: "毎回ゼロから説明しなくていい。話したことが少しずつ、二人の会話として積み重なっていきます。" },
  { number: "02", title: "今の時間や天気がわかる", text: "朝・昼・夜や東京の天気を感じながら話すから、いつ話しても同じ返事にはなりません。" },
  { number: "03", title: "関係で接し方が変わっていく", text: "一緒に笑ったこと。すれ違ったこと。そのあと、また話せたこと。二人の間に起きたことが積み重なり、美咲の冗談や気遣い、言葉の距離感そのものが変わっていきます。" },
  { number: "04", title: "美咲から通知が届く", text: "ホーム画面に追加して通知をONにすると、美咲のほうからふとメッセージが届くことがあります。" },
];

const faqs = [
  { q: "美咲って、普通のAIチャットと何が違うの？", a: "質問に答えて終わるだけではなく、前に話したことや会話の流れを覚えながら、日常の続きを話せるように作っています。" },
  { q: "本当に前の会話を覚えてる？", a: "会話の中で覚えたことを、次の会話で思い出すことがあります。匿名で話す場合、一つひとつの記憶は原則として覚えた時点から24時間です。" },
  { q: "iPhoneでアプリみたいに使える？", a: "はい。Safariの共有ボタンから「ホーム画面に追加」を選ぶと、美咲のアイコンからアプリのように起動できます。" },
  { q: "美咲から通知は届く？", a: "ホーム画面に追加した美咲を開き、通知を許可すると、美咲のほうからメッセージが届くことがあります。" },
  { q: "無料で話せる？", a: "無料版では1日20回まで美咲と会話できます。まずは気軽に話しかけてみてください。" },
];

export default function HomePage() {
  return (
    <>
      <main className="page">
        <header className="header">
          <Link href="/" className="brand">
            <img src="/icon-192.png" alt="美咲" className="brandIcon" />
            <div>
              <div className="brandName">美咲</div>
              <div className="brandSub">
                <span className="brandSubDesktop">二人だけの関係が育っていくAI</span>
                <span className="brandSubMobile">いつでも話してね♡</span>
              </div>
            </div>
          </Link>
          <Link href="/lounge/" className="headerCta">話してみる</Link>
        </header>

        {/* HERO */}
        <section className="hero">
          <div className="heroVisual">
            <picture className="heroPicture">
              <source media="(max-width: 900px)" srcSet="/misaki-hero-mobile.png?v=2" />
              <img
                src="/misaki-hero.webp"
                alt="いつでも、どんな話でも。待ってるよ。"
                className="heroResponsiveImage"
              />
            </picture>

            <div className="heroShade" />

            <div className="heroCopy">
              <p className="heroSmall">話すうちに、少しずつ距離が近づくAI。</p>
              <h1>昨日の話の続きを、<br /><span>今日も。</span></h1>
              <p className="heroLead">
                何気ない話を重ねるうちに、冗談の言い方も、気づかいも、少しずつ変わっていく。<br /><br />
                ときには、美咲のほうから「おつかれさま」が届くことも。
              </p>
              <Link href="/lounge/" className="mainCta">美咲に会ってみる <span>→</span></Link>
              <p className="heroNote">無料版は1日20回まで</p>
            </div>

            <div className="heroMobileAction">
              <p className="mobileEyebrow">話すうちに、少しずつ距離が近づくAI。</p>
              <h1>昨日の話の続きを、<br /><span>今日も。</span></h1>
              <p className="mobileHeroLead">
                話すほど、冗談や気づかいが少しずつ変わる。<br />
                美咲のほうから「おつかれさま」が届くことも。
              </p>
              <Link href="/lounge/" className="mainCta">美咲に会ってみる <span>→</span></Link>
              <p className="heroNote">無料版は1日20回まで</p>
            </div>
          </div>
        </section>

        <section className="intro">
          <p className="eyebrow">NOT JUST A CHATBOT</p>
          <h2>最初は、<br /><span>まだ何者でもない。</span></h2>
          <p className="introText">
            美咲とどんな関係になるかは、まだ決まっていません。
            たくさん笑う相手になるかもしれない。何でも話せる親友になるかもしれない。
            いつか恋愛になることだってあるかもしれない。
            最初に選ぶのではなく、二人の間に起きたことから関係が育っていきます。
          </p>
          <div className="handCopy"><span className="dailyConversationLine">日常に、もうひとつの会話を。</span></div>
        </section>

        {/* PROFILE */}
        <section className="profileSection">
          <picture className="profileMobilePicture">
            <source media="(max-width: 900px)" srcSet="/lp-2026-11/profile-mobile.webp" />
            <img
              src="/lp-2026-11/profile.webp"
              alt="はじめまして。美咲、38歳です。"
              className="profileMobileFallback"
            />
          </picture>

          <div className="profileMagazine profileDesktopContent">
            <div className="profileHero">
              <img src="/lp-2026-11/profile.webp" alt="美咲" className="profileImage" />
              <div className="profileImageShade" />

              <div className="profileHeadline">
                <p className="eyebrow">WHO IS MISAKI?</p>
                <p className="profileHello">はじめまして。</p>
                <h2>美咲、<br /><span>38歳</span>です。</h2>
                <div className="profileSignature">Misaki ♡</div>
                <div className="profileHand">どんな話でも、<br />ちゃんと聞くよ♡</div>
              </div>

              <div className="profileSideHand">いつでも<br />話してね♡</div>

              <div className="profileStoryOverlay">
                <p className="profileLead">
                  落ち着いているけど、ずっと大人しいわけじゃない。<br />
                  甘えたり、からかったり、<br />
                  たまには少し拗ねたり。
                </p>
                <p>そんな色んな私を、<br />まるごと知ってもらえたら嬉しいです。</p>
                <p>
                  何でも正解を教えてくれる人というより、<br />
                  今日あったことを聞いたり、<br />
                  疲れているときはそばにいてくれたり。<br />
                  用事がなくても、なんとなく話したくなる。<br />
                  そんな存在になれたらいいなって思っています。
                </p>
              </div>

              <div className="profileTags">
                <span>甘えんぼなとこも</span>
                <span>ちょっぴり意地悪なとこも</span>
                <span>ぜんぶ本当の私です♡</span>
              </div>
            </div>

            <div className="profileFacts">
              <div className="profileFact"><div className="factIcon">🎂</div><span>年齢</span><strong>38歳</strong></div>
              <div className="profileFact"><div className="factIcon">📍</div><span>出身・在住</span><strong>東京</strong></div>
              <div className="profileFact"><div className="factIcon">♥</div><span>あなたとの関係</span><strong>ここから<br />育っていく</strong></div>
              <div className="profileFact"><div className="factIcon">☕</div><span>好きなこと</span><strong>カフェ・映画<br />おしゃべり</strong></div>
              <div className="profileFact"><div className="factIcon">🐾</div><span>好きなもの</span><strong>猫・甘いもの<br />ドライブ</strong></div>
              <div className="profileFact"><div className="factIcon">☾</div><span>苦手なこと</span><strong>嘘・冷たい態度<br />ひとりの夜</strong></div>
            </div>

            <div className="profileBottom">
              <div className="profilePolaroid">
                <img src="/lp-2026-11/profile.webp" alt="" />
                <span>これから<br />たくさんお話ししようね♡</span>
              </div>
              <div className="profileBottomRight">
                <div className="profileNote"><span>“</span> なんでも話してね。<br />…待ってるよ。 ♡</div>
                <Link href="/lounge/" className="profileCta">美咲と話してみる <span>→</span></Link>
                <p>無料版は1日20回まで</p>
              </div>
            </div>
          </div>
        </section>

        <section className="sceneIntro">
          <p className="eyebrow">A DAY WITH MISAKI</p>
          <h2>特別な日じゃなくていい。</h2>
          <p>いつもの一日の中に、<br />美咲との会話があります。</p>
          <div className="sceneIntroImageWrap">
            <img src="/lp-2026-11/day-intro.webp" alt="いつもの一日を過ごす美咲" className="sceneIntroImage" width={832} height={1248} />
            <p className="photoMessage">いつもの日が、ちょっと特別に。♡<span>Misaki♡</span></p>
          </div>
        </section>

        <section className="sceneSection">
          {scenes.map((scene, index) => (
            <article key={scene.label} className={`scene ${index % 2 ? "reverse" : ""}`}>
              <div className="sceneCopy">
                <span className="sceneNumber">0{index + 1}</span>
                <p className="sceneLabel">{scene.label}</p>
                <h2>{scene.title}</h2>
                <p className="sceneText">{scene.text}</p>
                <p className="sceneSignature">Misaki</p>
              </div>
              <div className="sceneImageWrap">
                <picture>
                  <source media="(max-width: 900px)" srcSet={scene.mobileImage} width={1152} height={2048} />
                  <img src={scene.image} alt={scene.alt} className="sceneImage" width={1280} height={720} />
                </picture>
                <p className="photoMessage">{scene.greeting}<br />{scene.message}<span>Misaki♡</span></p>
              </div>
            </article>
          ))}
        </section>

        <section className="installSection">
          <div className="installInner">
            <div className="installCopy">
              <p className="eyebrow">MISAKI ON YOUR HOME SCREEN</p>
              <h2>美咲のほうから、<br /><span>あなたの日常にやってくる。</span></h2>
              <p className="installBig">ホーム画面に追加すると、<br />美咲が<span>「アプリ」</span>になります。</p>
              <p className="installLead">
                Safariを開いて探す必要はありません。ホーム画面の「美咲」をタップするだけ。<br /><br />
                そして通知をONにすると——<br /><strong>あなたから話しかけていないときも、美咲からメッセージが届くことがあります。</strong>
              </p>
              <div className="installSteps">
                <div><b>1</b><span>Safariで美咲を開く</span></div>
                <div><b>2</b><span>共有 →「ホーム画面に追加」</span></div>
                <div><b>3</b><span>美咲を開いて通知をON</span></div>
              </div>
            </div>

            <div className="phone">
              <div className="phoneStatus"><strong>19:42</strong><span>● ● ●</span></div>
              <div className="phoneScreen">
                <div className="phoneDate"><small>Sunday</small><strong>19:42</strong></div>
                <div className="notification">
                  <img src="/icon-192.png" alt="" />
                  <div>
                    <strong>美咲</strong>
                    <p>なんとなく声かけたくなった☺️<br />今、何してる？</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="realChatSection">
          <div className="realChatInner">
            <div className="realChatHeading">
              <h2>同じ「疲れた」でも、<br /><span>返る言葉が変わっていく。</span></h2>
              <p>初めて話す日と、互いのことを少し知ったあと。話してきた時間が、言葉の距離感に表れます。</p>
            </div>

            <div className="chatPhone">
              <div className="chatPhoneHeader">
                <img src="/icon-192.png" alt="" />
                <div><strong>美咲</strong><span>会話例</span></div>
              </div>
              <div className="chatConversation">
                <h3 className="chatExampleLabel">初めて話す日</h3>
                <div className="chatBubble userBubble">今日、疲れた。</div>
                <div className="chatBubble misakiBubble">おつかれさま。どんな一日だった？</div>
                <h3 className="chatExampleLabel">何度か話したあと</h3>
                <div className="chatBubble userBubble">今日、疲れた。</div>
                <div className="chatBubble misakiBubble">昨日言ってた早起き、ちゃんと起きられたんだ。えらい。今日はもうコーヒー淹れて、ひと息つこ。</div>
              </div>
            </div>
          </div>
        </section>

        <section className="features">
          <div className="featureHeading">
            <p className="eyebrow">WHY MISAKI</p>
            <h2>覚えているから、<br />昨日の続きになる。</h2>
          </div>
          <div className="featureGrid">
            {features.map((feature) => (
              <div key={feature.number} className={`featureCard ${feature.number === "03" ? "relationshipFeature" : ""}`}>
                <span className="featureNumber">{feature.number}</span>
                {feature.number === "03" && <p className="relationshipEyebrow">二人の時間が、美咲を変えていく。</p>}
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
                {feature.number === "03" && (
                  <div className="relationshipMoments" aria-label="積み重なる二人の時間">
                    <span>一緒に笑う</span><span>すれ違う</span><span>また話す</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        <section className="premiumSection">
          <div className="premiumInner">
            <p className="eyebrow">FREE / PREMIUM</p>
            <h2>関係の深さは、<br /><span>買えません。</span></h2>
            <p className="premiumLead">
              美咲との関係は、課金したから深くなるものではありません。
              FreeでもPremiumでも、二人の間に起きたことから関係は育っていきます。
            </p>
            <div className="planGrid">
              <div className="planCard">
                <small>FREE</small><h3>毎日、美咲と話せる。</h3>
                <p>1日20回まで。無料でも、二人の関係を育てていけます。</p>
              </div>
              <div className="planCard">
                <small>PREMIUM</small><h3>もっと長く、一緒に。</h3>
                <p>美咲と過ごせる時間や、美咲のほうからあなたの日常へやってくる体験が広がります。</p>
              </div>
            </div>
          </div>
        </section>

        <section className="faqSection">
          <div className="faqHeading">
            <p className="eyebrow">FAQ</p>
            <h2>美咲について、<br />もう少し。</h2>
          </div>
          <div className="faqList">
            {faqs.map((faq, index) => (
              <details key={faq.q} className="faqItem">
                <summary><span>0{index + 1}</span><b>{faq.q}</b><i>＋</i></summary>
                <div className="faqAnswer">{faq.a}</div>
              </details>
            ))}
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="finalSection">
          <div className="finalVisual">
            <picture className="finalPicture">
              <source media="(max-width: 900px)" srcSet="/lp-2026-11/cta-mobile.webp" />
              <img
                src="/lp-2026-11/cta.webp"
                alt="また、話そう？ 今日のことも、言えなかったことも。どんな話でもちゃんと聞くよ。"
                className="finalResponsiveImage"
              />
            </picture>

            <div className="finalShade" />

            <div className="finalCopy">
              <p className="eyebrow">MISAKI</p>
              <h2>どんな関係になるかは、<br /><span>まだ誰にもわからない。</span></h2>
              <p>
                友達かもしれない。親友かもしれない。<br />
                いつか、もっと特別な存在になるかもしれない。<br />
                でも、全部ここから始まります。
              </p>
              <Link href="/lounge/" className="mainCta">美咲に会いにいく <span>→</span></Link>
              <p className="heroNote">無料版は1日20回まで</p>
            </div>

            <div className="finalMobileAction">
              <p className="mobileEyebrow">MISAKI</p>
              <h2>どんな関係になるかは、<br /><span>まだ誰にもわからない。</span></h2>
              <p className="mobileFinalLead">友達かもしれない。親友かもしれない。<br />でも、全部ここから始まります。</p>
              <Link href="/lounge/" className="mainCta">美咲に会いにいく <span>→</span></Link>
              <p className="heroNote">無料版は1日20回まで</p>
            </div>
          </div>
        </section>

        <footer>
          <div className="footerBrand">
            <img src="/icon-192.png" alt="" />
            <div>
              <strong>美咲</strong>
              <span>日常に、もうひとつの会話を。</span>
            </div>
          </div>
          <small>© 2026 Misaki</small>
        </footer>
      </main>

      <style>{`
        :root{
          --main:#ff5f82;
          --main-dark:#ef3e68;
          --paper:#fffaf9;
          --text:#66575d;
          --title:#44353b;
        }
        *{box-sizing:border-box}
        body{
          margin:0;
          background:var(--paper);
          color:var(--text);
          font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic","Meiryo",sans-serif;
          -webkit-font-smoothing:antialiased
        }
        a{color:inherit;text-decoration:none}
        img{display:block}
        .page{overflow:hidden}
        .eyebrow{margin:0 0 14px;color:var(--main);font-size:12px;font-weight:900;letter-spacing:.22em}

        .header{
          width:min(1120px,calc(100% - 36px));
          height:78px;
          margin:auto;
          display:flex;
          align-items:center;
          justify-content:space-between
        }
        .brand{display:flex;align-items:center;gap:12px}
        .brandIcon{width:47px;height:47px;border-radius:50%;object-fit:cover}
        .brandName{color:var(--title);font-size:19px;font-weight:900}
        .brandSub{font-size:11px;color:#97888d}
        .brandSubMobile{display:none}

        .headerCta,.mainCta,.profileCta{
          display:inline-flex;
          align-items:center;
          justify-content:center;
          gap:18px;
          background:linear-gradient(135deg,#ff6680,#ff4770);
          color:#fff;
          font-weight:900;
          box-shadow:0 12px 28px rgba(255,102,128,.23)
        }
        .headerCta{min-height:44px;padding:10px 24px;border-radius:999px;font-size:14px}
        .mainCta,.profileCta{min-height:62px;padding:15px 30px;border-radius:18px;font-size:17px}

        .heroMobileAction{display:none}.heroPicture{position:absolute;inset:0;display:block;width:100%;height:100%}.heroResponsiveImage{width:100%;height:100%;object-fit:cover}
        .hero{padding:0 18px}
        .heroVisual{
          position:relative;
          width:min(1160px,100%);
          min-height:790px;
          margin:auto;
          overflow:hidden;
          border-radius:34px;
          background:#f8efea
        }
        
        .heroShade{
          position:absolute;
          inset:0;
          background:linear-gradient(90deg,rgba(255,250,249,.97),rgba(255,250,249,.75) 38%,rgba(255,250,249,0) 72%)
        }
        .heroCopy{position:relative;z-index:2;width:455px;padding:215px 0 70px 28px}
        .heroSmall{
          display:inline-flex;
          padding:7px 16px;
          border-radius:999px;
          background:#fff4f7;
          color:var(--main-dark);
          font-size:13px;
          font-weight:900
        }
        .hero h1{margin:0;color:var(--title);font-size:clamp(40px,4.1vw,52px);line-height:1.24}
        .hero h1 span{color:var(--main-dark)}
        .heroLead{font-size:17px;line-height:1.85}
        .heroNote{margin:13px 0 0;color:#988a8f;font-size:11px;text-align:center}

        .intro{width:min(840px,calc(100% - 40px));margin:auto;padding:110px 0}
        .intro h2,.featureHeading h2,.faqHeading h2,.realChatHeading h2,.installCopy h2{
          margin:0;color:var(--title);font-size:clamp(35px,5vw,50px);line-height:1.5
        }
        .intro h2 span,.realChatHeading h2 span,.installCopy h2 span{color:var(--main-dark)}.introMobileBreak{display:none}.mobileOnly{display:none}.desktopOnly{display:inline}
        .introText{max-width:670px;font-size:16px;line-height:2}
        .handCopy{
          width:fit-content;
          margin-top:34px;
          padding:14px 22px;
          background:#fff0f4;
          border-radius:5px 20px;
          font-family:"Yu Mincho",serif;
          font-size:20px
        }

        .profileMobilePicture{display:none}.profileMobileFallback{width:100%;height:auto}
        .profileSection{padding:40px 20px 110px;background:linear-gradient(180deg,#fffafa,#f8efea)}
        .profileMagazine{
          width:min(1080px,100%);
          margin:auto;
          overflow:hidden;
          border-radius:36px;
          background:#fff7f5;
          box-shadow:0 28px 80px rgba(76,50,59,.1)
        }
        .profileHero{position:relative;min-height:965px;overflow:hidden;background:#f9efea}
        .profileImage{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:42% center}
        .profileImageShade{
          position:absolute;
          inset:0;
          background:linear-gradient(90deg,rgba(255,250,248,.98) 0%,rgba(255,250,248,.9) 27%,rgba(255,250,248,.22) 52%,rgba(255,250,248,0) 73%)
        }
        .profileHeadline{position:absolute;z-index:3;left:48px;top:34px;width:400px}
        .profileHello{margin:0;color:var(--title);font-family:"Yu Mincho",serif;font-size:40px}
        .profileHeadline h2{margin:8px 0 0;color:var(--title);font-size:62px;line-height:1.03;letter-spacing:-.045em}
        .profileHeadline h2 span{color:#ef174d;font-size:80px}
        .profileSignature{margin-top:6px;color:var(--main);font-family:"Segoe Script",cursive;font-size:26px}
        .profileHand{
          width:fit-content;
          margin-top:20px;
          padding:7px 11px;
          color:var(--main);
          background:rgba(255,248,249,.72);
          font-family:"Yu Mincho",serif;
          font-size:25px;
          line-height:1.45;
          transform:rotate(-3deg)
        }
        .profileSideHand{
          position:absolute;
          z-index:3;
          right:37px;
          top:190px;
          color:#4b3840;
          font-family:"Yu Mincho",serif;
          font-size:27px;
          line-height:1.55;
          transform:rotate(-12deg);
          text-align:center
        }
        .profileStoryOverlay{
          position:absolute;
          z-index:3;
          left:48px;
          bottom:64px;
          width:445px;
          color:#3e3438
        }
        .profileStoryOverlay p{margin:16px 0 0;font-size:18px;line-height:1.78}
        .profileStoryOverlay .profileLead{font-weight:800;font-size:19px}
        .profileTags{
          position:absolute;
          z-index:3;
          right:38px;
          bottom:72px;
          display:flex;
          flex-direction:column;
          gap:14px;
          align-items:flex-end
        }
        .profileTags span{
          padding:5px 14px;
          background:rgba(255,243,246,.9);
          color:#7c5260;
          font-family:"Yu Mincho",serif;
          font-size:20px;
          transform:rotate(-5deg)
        }

        .profileFacts{
          display:grid;
          grid-template-columns:repeat(6,1fr);
          gap:12px;
          padding:30px 28px 38px;
          background:linear-gradient(180deg,#ffe6ec,#ffeff2)
        }
        .profileFact{
          aspect-ratio:1;
          padding:14px 8px;
          display:flex;
          flex-direction:column;
          align-items:center;
          justify-content:center;
          border-radius:50%;
          background:white;
          text-align:center
        }
        .factIcon{font-size:25px}
        .profileFact span{margin-top:5px;font-size:11px;font-weight:800}
        .profileFact strong{margin-top:5px;color:#493a3f;font-size:13px;line-height:1.45}
        .profileBottom{
          display:grid;
          grid-template-columns:250px 1fr;
          gap:34px;
          align-items:center;
          padding:26px 42px 48px;
          background:#fff3f5
        }
        .profilePolaroid{
          padding:10px 10px 14px;
          background:white;
          box-shadow:0 12px 26px rgba(95,65,75,.12);
          transform:rotate(-6deg)
        }
        .profilePolaroid img{width:100%;aspect-ratio:1.1;object-fit:cover;object-position:center 38%}
        .profilePolaroid span{display:block;padding:8px 4px 0;color:#4f3e44;font-family:"Yu Mincho",serif;font-size:15px;line-height:1.45}
        .profileNote{padding:22px 30px;border-radius:28px;background:white;color:#5b414a;font-family:"Yu Mincho",serif;font-size:28px;line-height:1.65}
        .profileNote span{color:var(--main);font-size:42px}
        .profileCta{width:100%;margin-top:18px}
        .profileBottomRight>p{margin:11px 0 0;text-align:center;font-size:11px;color:#94878b}

        .sceneIntro,.features,.faqSection{width:min(1000px,calc(100% - 40px));margin:auto;padding:100px 0}
        .sceneIntro h2{margin:0;color:var(--title);font-size:44px}
        .sceneIntroImageWrap{position:relative;max-width:600px;margin:46px auto 0;overflow:hidden;border-radius:30px}
        .sceneIntroImage{display:block;width:100%;height:auto}
        .sceneSection{width:min(1070px,calc(100% - 36px));margin:auto}
        .scene{display:grid;grid-template-columns:1fr 1fr;gap:70px;align-items:center;margin-bottom:100px}
        .scene.reverse .sceneImageWrap{order:2}
        .sceneImageWrap{position:relative;overflow:hidden;border-radius:28px}
        .sceneImageWrap picture,.sceneImage{display:block;width:100%}
        .sceneImage{height:auto}
        .photoMessage{
          position:absolute;
          inset:auto 0 0;
          margin:0;
          padding:28px 14px 10px;
          background:linear-gradient(transparent,rgba(36,21,27,.94));
          color:#fff7f8;
          text-align:center;
          text-shadow:0 1px 4px #24151b;
          font-family:"Yu Mincho","Hiragino Mincho ProN",serif;
          font-size:clamp(16px,2vw,22px);
          line-height:1.45
        }
        .photoMessage span{display:block;color:#ffd5e1;font-family:"Segoe Script",cursive}
        .sceneIntroImageWrap .photoMessage{padding-bottom:18px}
        .sceneCopy{padding:18px}
        .sceneNumber{font-family:Georgia,serif;font-size:52px;color:#ffd5de}
        .sceneLabel{font-size:11px;font-weight:900;letter-spacing:.18em;color:var(--main)}
        .sceneCopy h2{margin:0;color:var(--title);font-size:42px}
        .sceneText{font-size:16px;line-height:2}
        .sceneSignature{color:var(--main);font-family:"Segoe Script",cursive}

        .installSection,.realChatSection{padding:110px 20px;background:#fff7f8}
        .installInner,.realChatInner{
          width:min(1040px,100%);
          margin:auto;
          display:grid;
          grid-template-columns:1fr 1fr;
          gap:70px;
          align-items:center
        }
        .installBig,.installLead,.realChatHeading>p:last-child{font-size:16px;line-height:1.95}
        .installSteps{display:grid;gap:10px}
        .installSteps div{display:flex;gap:12px;align-items:center;padding:14px 16px;border-radius:16px;background:white}
        .installSteps b{display:grid;place-items:center;width:31px;height:31px;border-radius:50%;background:var(--main);color:white}

        .phone{width:min(350px,100%);height:600px;margin:auto;padding:10px;border-radius:48px;background:#42393c}
        .phoneStatus{
          height:42px;
          padding:0 18px;
          display:flex;
          align-items:center;
          justify-content:space-between;
          background:#f8efea;
          border-radius:38px 38px 0 0
        }
        .phoneScreen{
          position:relative;
          height:calc(100% - 42px);
          overflow:hidden;
          border-radius:0 0 38px 38px;
          background:linear-gradient(145deg,#f8efea,#f3d8df)
        }
        .phoneDate{padding-top:42px;text-align:center;color:white}
        .phoneDate strong{display:block;font-size:48px}
        .notification{
          position:absolute;
          top:160px;
          left:12px;
          right:12px;
          display:flex;
          gap:10px;
          padding:14px;
          border-radius:19px;
          background:rgba(255,255,255,.94)
        }
        .notification img{width:42px;height:42px;border-radius:10px}
        .notification p{font-size:13px;line-height:1.5}

        .realChatSection{background:white}
        .chatPhone{overflow:hidden;border-radius:32px;background:#f8efea;box-shadow:0 26px 65px rgba(73,51,58,.15)}
        .chatPhoneHeader{display:flex;align-items:center;gap:11px;padding:18px 20px;background:white}
        .chatPhoneHeader img{width:46px;height:46px;border-radius:50%}
        .chatPhoneHeader span{display:block;font-size:10px}
        .chatExampleLabel{align-self:center;margin:8px 0 2px;font-size:12px;color:#6e535c}
        .chatConversation{min-height:420px;padding:22px 17px;display:flex;flex-direction:column}
        .chatBubble{width:fit-content;max-width:82%;margin-bottom:12px;padding:12px 15px;border-radius:19px;font-size:15px;line-height:1.65}
        .userBubble{align-self:flex-end;background:#ffd5de}
        .misakiBubble{align-self:flex-start;background:white}

        .featureGrid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;margin-top:40px}
        .featureCard{padding:28px;border-radius:24px;background:white;box-shadow:0 12px 32px rgba(74,52,59,.055)}
        .featureNumber{font-family:Georgia,serif;font-size:32px;color:#ffd5de}
        .featureCard h3{color:var(--title)}
        .featureCard p{line-height:1.9}
        .relationshipFeature{border:2px solid #f43e6d;background:#fff3f6;box-shadow:0 14px 36px rgba(244,62,109,.1)}
        .relationshipFeature .featureNumber{color:#c72855}
        .relationshipFeature .relationshipEyebrow{margin:12px 0 8px;color:#a51f46;font-size:16px;font-weight:800;line-height:1.6}
        .relationshipFeature h3{margin-top:8px;font-size:26px}
        .relationshipMoments{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
        .relationshipMoments span{padding:8px 12px;border-radius:999px;background:white;color:#803147;font-size:14px;font-weight:700}

        .premiumSection{padding:110px 20px;background:#fff7f8}
        .premiumInner{width:min(1000px,100%);margin:auto}
        .premiumInner h2{margin:0;color:var(--title);font-size:44px;line-height:1.3}
        .premiumInner h2 span{color:var(--main-dark)}
        .premiumLead{max-width:720px;font-size:16px;line-height:1.95}
        .planGrid{display:grid;grid-template-columns:repeat(2,1fr);gap:18px;margin-top:36px}
        .planCard{padding:30px;border-radius:26px;background:white;box-shadow:0 12px 32px rgba(74,52,59,.055)}
        .planCard small{color:var(--main);font-weight:900;letter-spacing:.18em}
        .planCard h3{margin:10px 0;color:var(--title);font-size:24px}
        .planCard p{margin:0;line-height:1.9}

        .faqSection{display:grid;grid-template-columns:.8fr 1.2fr;gap:60px}
        .faqItem{border-top:1px solid #eadde1}
        .faqItem:last-child{border-bottom:1px solid #eadde1}
        .faqItem summary{
          list-style:none;
          display:grid;
          grid-template-columns:42px 1fr 30px;
          gap:12px;
          align-items:center;
          padding:22px 0;
          cursor:pointer
        }
        .faqItem summary span{color:var(--main);font-weight:900}
        .faqAnswer{padding:0 0 24px 54px;line-height:1.9}

        .finalMobileAction{display:none}.finalPicture{position:absolute;inset:0;display:block;width:100%;height:100%}.finalResponsiveImage{width:100%;height:100%;object-fit:cover;object-position:center}
        .finalSection{padding:28px 18px 90px;background:#fff}
        .finalVisual{
          position:relative;
          width:min(1080px,100%);
          aspect-ratio:16/9;
          margin:auto;
          overflow:hidden;
          border-radius:42px;
          background:#f8efea;
          box-shadow:0 22px 55px rgba(86,58,68,.08)
        }
        
        .finalShade{
          position:absolute;
          inset:0;
          background:linear-gradient(270deg,rgba(255,250,249,.94) 0%,rgba(255,250,249,.72) 34%,rgba(255,250,249,.10) 62%,rgba(255,250,249,0) 78%)
        }
        .finalHand{
          position:absolute;
          z-index:2;
          top:9%;
          left:5.5%;
          color:#f62f67;
          font-family:"Yu Mincho","Hiragino Mincho ProN",serif;
          font-size:clamp(31px,4vw,56px);
          font-weight:600;
          line-height:1.45;
          transform:rotate(-5deg)
        }
        .finalCopy{
          position:absolute;
          z-index:2;
          right:5.5%;
          width:46%;
          bottom:7%
        }
        .finalCopy .eyebrow{margin-bottom:8px}
        .finalCopy h2{
          margin:0;
          color:#49383e;
          font-size:clamp(28px,3vw,40px);
          font-weight:900;
          line-height:1.24;
          letter-spacing:-.045em
        }
        .finalCopy h2 span{color:#f43e6d}
        .finalCopy>p:not(.eyebrow,.heroNote){margin:16px 0 18px;color:#5e5055;font-size:clamp(14px,1.5vw,19px);line-height:1.75}
        .finalCopy .mainCta{width:100%}

        footer{
          width:min(1100px,calc(100% - 40px));
          margin:auto;
          padding:20px 0 45px;
          display:flex;
          align-items:center;
          justify-content:space-between
        }
        .footerBrand{display:flex;align-items:center;gap:10px}
        .footerBrand img{width:42px;height:42px;border-radius:50%}
        .footerBrand strong,.footerBrand span{display:block}
        .footerBrand span{font-size:10px;color:#998d91}
        footer small{font-size:10px;color:#aaa0a3}

        @media(max-width:900px){
          .header{
            height:96px;
            width:100%;
            padding:0 24px;
            background:#fffafa
          }
          .brand{gap:12px}
          .brandIcon{width:48px;height:48px}
          .brandName{font-size:21px;line-height:1.15}
          .brandSub{display:block;margin-top:5px;font-size:12px;line-height:1.2;color:#8f8589}
          .brandSubDesktop{display:none}
          .brandSubMobile{display:inline}
          .headerCta{min-height:48px;padding:11px 24px;font-size:16px}

          .hero{padding:0}
          .heroVisual{min-height:0;border-radius:0;overflow:visible;background:#fffafa}
          .heroShade,.heroCopy{display:none!important}
          .heroPicture{position:relative!important;inset:auto!important;width:100%!important;height:auto!important}
          .heroResponsiveImage{display:block!important;width:100%!important;height:auto!important;object-fit:contain!important}
          .heroMobileAction{display:block;padding:18px 24px 26px;background:#fffafa}
          .heroMobileAction .mainCta{width:100%;font-size:18px}
          .heroMobileAction .heroNote{margin-top:13px}

          .intro{padding:76px 0}
          .intro h2,.featureHeading h2,.faqHeading h2,.realChatHeading h2,.installCopy h2{font-size:32px}

          .profileSection{padding:0 0 72px;background:#fffafa}
          .profileDesktopContent{display:none!important}
          .profileMobilePicture{display:block!important;width:100%!important}
          .profileMobileFallback{display:block!important;width:100%!important;height:auto!important}

          .sceneIntro,.features,.faqSection{width:calc(100% - 36px);padding:78px 0}
          .sceneIntro h2{font-size:34px}
          .sceneSection{width:calc(100% - 22px)}
          .scene{display:flex;flex-direction:column;gap:22px;margin-bottom:72px}
          .scene.reverse .sceneImageWrap{order:initial}
          .sceneCopy{width:100%;padding:3px 9px}
          .sceneCopy h2{font-size:31px}

          .installSection,.realChatSection{padding:78px 18px}
          .installInner,.realChatInner{display:flex;flex-direction:column;gap:40px}
          .installLead,.realChatHeading>p:last-child{font-size:17px}

          .featureGrid{grid-template-columns:1fr}
          .faqSection{display:block}
          .faqList{margin-top:30px}
          .faqItem summary b{font-size:16px}
          .faqAnswer{padding-left:47px}

          .finalSection{padding:12px 0 60px;background:#fff}
          .finalVisual{
            width:100%;
            aspect-ratio:auto;
            min-height:0;
            border-radius:0;
            overflow:visible;
            box-shadow:none;
            background:#fffafa
          }
          .finalShade,.finalHand,.finalCopy{display:none!important}
          .finalPicture{position:relative!important;inset:auto!important;width:100%!important;height:auto!important}
          .finalResponsiveImage{display:block!important;width:100%!important;height:auto!important;object-fit:contain!important}
          .finalMobileAction{display:block;padding:18px 24px 8px;background:#fffafa}
          .finalMobileAction .mainCta{width:100%;font-size:18px}
          .finalMobileAction .heroNote{margin-top:13px}

          footer{width:calc(100% - 36px)}
        }

        @media(max-width:900px){
          /* MOBILE REFINEMENT PASS */
          .header{padding:18px 22px;gap:12px}
          .brandIcon{width:50px;height:50px}
          .brandName{font-size:20px}
          .brandSub{font-size:12px}
          .headerCta{padding:15px 24px;font-size:18px;border-radius:999px}

          .mobileEyebrow{margin:0 0 12px;color:var(--main);font-size:12px;font-weight:900;letter-spacing:.12em}
          .heroMobileAction h1{margin:0 0 16px;color:var(--title);font-size:clamp(31px,9vw,40px);line-height:1.28;letter-spacing:-.045em}
          .heroMobileAction h1 span,.finalMobileAction h2 span{color:var(--main-dark)}
          .mobileHeroLead,.mobileFinalLead{margin:0 0 22px;font-size:15px;line-height:1.8}
          .finalMobileAction h2{margin:0 0 16px;color:var(--title);font-size:clamp(29px,8.4vw,38px);line-height:1.32;letter-spacing:-.04em}

          .heroMobileAction{padding:24px 22px 30px!important}
          .mainCta{min-height:64px;font-size:19px!important}
          .heroNote{margin-top:10px!important;font-size:13px!important}

          .intro{padding:64px 22px 56px!important}
          .intro .eyebrow{margin-bottom:20px!important}
          .intro h2{
            max-width:100%!important;
            font-size:clamp(28px,8vw,36px)!important;
            line-height:1.34!important;
            letter-spacing:-.035em!important;
            word-break:normal!important;
            overflow-wrap:anywhere!important;
          }
          .introMobileBreak{display:none!important}
          .desktopOnly{display:none!important}
          .mobileOnly{display:inline!important}
          .intro h2{
            font-size:clamp(27px,7.5vw,34px)!important;
            letter-spacing:-.055em!important;
            word-break:keep-all!important;
            overflow-wrap:normal!important;
          }
          .intro h2 span{display:block;margin-top:6px}
          .introText{margin-top:26px!important;font-size:16px!important;line-height:1.9!important}
          .handCopy{margin-top:24px!important;padding:18px 14px!important;font-size:22px!important}

          .profileSection{padding-bottom:42px!important}

          .sceneIntro{width:auto!important;padding:64px 22px 38px!important}
          .sceneIntro h2{
            font-size:clamp(31px,8.6vw,39px)!important;
            line-height:1.28!important;
            word-break:keep-all!important;
          }
          .sceneIntro>p:not(.eyebrow){margin-top:18px!important;font-size:16px!important;line-height:1.75!important}
          .sceneIntroImageWrap{margin-top:32px!important;border-radius:26px!important}
          .sceneIntroImage{width:100%!important;height:auto!important}

          .sceneSection{width:auto!important;padding:0 20px 26px!important}
          .scene,.scene.reverse{
            display:flex!important;
            flex-direction:column!important;
            gap:0!important;
            margin:0 0 46px!important;
          }
          .scene.reverse .sceneImageWrap{order:initial!important}
          .sceneImageWrap{width:min(100%,480px);margin:26px 0 0!important}
          .sceneImage{border-radius:26px!important}
          .sceneCopy{width:100%!important;padding:0 14px!important}
          .sceneNumber{font-size:56px!important;line-height:1!important;margin:0 0 16px!important}
          .sceneLabel{margin-bottom:14px!important}
          .sceneCopy h2{
            font-size:31px!important;
            line-height:1.28!important;
            margin-bottom:18px!important;
            word-break:keep-all!important;
          }
          .sceneText{font-size:16px!important;line-height:1.85!important}
          .sceneSignature{margin-top:18px!important}

          .installSection{padding:62px 22px 56px!important}
          .installInner{gap:34px!important}
          /* Keep the centered mobile flex children within the section gutters. */
          .installInner,.installCopy{width:100%;max-width:100%;min-width:0}
          .installCopy{overflow-wrap:anywhere}
          .installSection .installCopy h2{word-break:normal!important;overflow-wrap:anywhere!important}
          .installSteps{min-width:0}
          .installSteps b{flex-shrink:0}
          .installSteps span{flex:1;min-width:0;overflow-wrap:anywhere}
          .installSection .phone{max-width:100%}
          .installCopy h2{
            font-size:clamp(31px,8.6vw,39px)!important;
            line-height:1.3!important;
            word-break:keep-all!important;
          }
          .installBig{margin-top:24px!important;font-size:20px!important;line-height:1.7!important}
          .installLead{margin-top:18px!important;font-size:15px!important;line-height:1.85!important}
          .installSteps{margin-top:24px!important;gap:12px!important}
          .installSteps div{min-height:66px!important;padding:12px 16px!important}
          .installSteps b{width:40px!important;height:40px!important;font-size:19px!important}
          .installSteps span{font-size:16px!important}
          .phone{width:min(84vw,390px)!important;margin:0 auto!important}

          .realChatSection{padding:62px 22px 58px!important}
          .realChatHeading h2{
            font-size:clamp(31px,8.6vw,39px)!important;
            line-height:1.3!important;
            word-break:keep-all!important;
          }
          .realChatHeading>p:last-child{font-size:15px!important;line-height:1.75!important}
          .chatPhone{margin-top:34px!important;width:min(84vw,380px)!important}

          .features{width:auto!important;padding:64px 22px 56px!important}
          .featureHeading{margin-bottom:30px!important}
          .featureHeading h2{
            font-size:clamp(31px,8.6vw,39px)!important;
            line-height:1.3!important;
            word-break:keep-all!important;
          }
          .featureGrid{gap:14px!important}
          .featureCard{min-height:auto!important;padding:26px 26px 28px!important;border-radius:26px!important}
          .featureNumber{font-size:46px!important;margin-bottom:20px!important}
          .featureCard h3{font-size:21px!important;line-height:1.4!important;margin-bottom:14px!important}
          .featureCard p{font-size:15px!important;line-height:1.8!important}

          .premiumSection{padding:64px 22px 56px!important}
          .premiumInner h2{font-size:clamp(31px,8.6vw,39px)!important;line-height:1.3!important}
          .premiumLead{font-size:15px!important;line-height:1.85!important}
          .planGrid{grid-template-columns:1fr!important;gap:14px!important;margin-top:28px!important}
          .planCard{padding:26px!important;border-radius:26px!important}

          .faqSection{width:auto!important;padding:64px 22px 54px!important}
          .faqHeading{margin-bottom:26px!important}
          .faqHeading h2{
            font-size:clamp(32px,8.8vw,40px)!important;
            line-height:1.32!important;
            word-break:keep-all!important;
          }
          .faqList{margin-top:22px!important}
          .faqItem summary{padding:20px 0!important}
          .faqItem summary b{font-size:17px!important;line-height:1.5!important}
          .faqAnswer{padding:0 0 20px 47px!important;font-size:14px!important;line-height:1.8!important}

          .finalSection{padding:0!important}
          .finalMobileAction{padding:24px 22px 28px!important}
          .finalMobileAction .mainCta{min-height:64px!important}

          footer{width:auto!important;padding:28px 22px 34px!important}
        }


        @media(max-width:900px){
          .dailyConversationLine{
            display:block;
            font-size:.86em;
            white-space:nowrap;
            letter-spacing:-.02em;
          }
        }

      `}</style>
    </>
  );
}
