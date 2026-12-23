"use client";
import { conversationLocalStorage as localStorage, conversationSessionStorage as sessionStorage } from "../../lib/recovery-session";

import { startIndependentRecovery, checkRecoveryAdmission } from "../../lib/recovery-session";
import { hasSavedReply, isPendingReply, recoverWithBoundedChecks, type PendingReply } from "../../lib/pending-reply-recovery";
import { temporaryStateMessage } from "../../lib/temporary-state-error";

import { maintenanceMessage } from "../../lib/maintenance-result";

import { TEMPORARY_STATE_KEY, DEVICE_USER_KEY } from "../../lib/device-conversation";
import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  supabase,
} from "../../lib/supabase";

import {
  registerPushSubscription,
  sendTestPushNotification,
} from "../../lib/push-notifications";

type ChatMessage = {
  role: "misaki" | "user";
  text: string;
  requestId?: string;
};

type DailyUsage = {
  date: string;
  count: number;
};

type MisakiTodayMemory = {
  date: string;
  items: string[];
};

type Plan =
  | "free"
  | "premium";

type UsageRpcResult = {
  message_count?: number;
  remaining?: number;
  is_premium?: boolean;
};

type ApiUsage = {
  messageCount?: number;
  remaining?: number;
  isPremium?: boolean;
};

const STORAGE_KEY =
  "misaki-chat-history";

const MEMORY_KEY =
  "misaki-long-term-memory";

const RELATIONSHIP_KEY =
  "misaki-relationship-points";

const MISAKI_TODAY_MEMORY_KEY =
  "misaki-today-memory";

const MAX_MESSAGES = 60;

// 無料版は1日20往復まで
const FREE_DAILY_LIMIT = 20;

const INITIAL_MESSAGES:
  ChatMessage[] = [];



function getJapanDateKey() {
  return new Date()
    .toLocaleDateString(
      "ja-JP",
      {
        timeZone:
          "Asia/Tokyo",

        year:
          "numeric",

        month:
          "2-digit",

        day:
          "2-digit",
      }
    );
}

function getJapanCurrentTime() {
  return new Date()
    .toLocaleString(
      "ja-JP",
      {
        timeZone:
          "Asia/Tokyo",

        year:
          "numeric",

        month:
          "2-digit",

        day:
          "2-digit",

        weekday:
          "short",

        hour:
          "2-digit",

        minute:
          "2-digit",

        hour12:
          false,
      }
    );
}

function createEmptyTodayMemory():
  MisakiTodayMemory {
  return {
    date:
      getJapanDateKey(),

    items: [],
  };
}

function isPremiumActive(
  plan:
    | string
    | null
    | undefined,

  premiumUntil:
    | string
    | null
    | undefined
) {
  if (
    plan !==
    "premium"
  ) {
    return false;
  }

  if (
    !premiumUntil
  ) {
    return true;
  }

  const expiresAt =
    new Date(
      premiumUntil
    ).getTime();

  if (
    !Number.isFinite(
      expiresAt
    )
  ) {
    return false;
  }

  return (
    expiresAt >
    Date.now()
  );
}

function getFirstRpcRow<T>(
  value: unknown
): T | null {
  if (
    Array.isArray(
      value
    ) &&
    value.length >
      0
  ) {
    return value[0] as T;
  }

  if (
    value &&
    typeof value ===
      "object"
  ) {
    return value as T;
  }

  return null;
}

export default function ChatPage() {
  const [historyDiagnostics, setHistoryDiagnostics] = useState<Record<string, number> | null>(null);
  const [showHistoryDiagnostics, setShowHistoryDiagnostics] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null);
  const [recoveryStarting, setRecoveryStarting] = useState(false);
  const [recoveryOwner, setRecoveryOwner] = useState<string | null>(null);
  async function openRecovery(code: string, owner: string, active: () => boolean) {
    const { data, error } = await supabase.auth.getSession();
    if (!active() || error || !data.session?.user.is_anonymous || data.session.user.id !== owner) return;
    if (!await checkRecoveryAdmission(fetch)) {
      if (active()) setSendError("今は新しい会話を始められません。少し待ってからもう一度開いてね。");
      return;
    }
    const { data: current, error: currentError } = await supabase.auth.getSession();
    if (!active() || currentError || !current.session?.user.is_anonymous || current.session.user.id !== owner) return;
    startIndependentRecovery(current.session.user, code, crypto.randomUUID());
    window.location.assign('/chat');
  }
  async function beginIndependentConversation() {
    if (recoveryStarting || !recoveryCode || !recoveryOwner) return;
    if (!window.confirm("古い状態を保全したまま、このタブで独立した新しい会話を始めます。古い会話や記憶は引き継ぎません。よろしいですか？")) return;
    setRecoveryStarting(true);
    try {
      await openRecovery(recoveryCode, recoveryOwner, () => true);
    } catch {
      setSendError("新しい会話を開始できませんでした。既存データは変更していません。");
    } finally {
      setRecoveryStarting(false);
    }
  }

  const [
    message,
    setMessage,
  ] =
    useState("");

  const [
    messages,
    setMessages,
  ] =
    useState<
      ChatMessage[]
    >(
      INITIAL_MESSAGES
    );

  const [pendingRecovery, setPendingRecovery] = useState(false);
  const [replyFeedback, setReplyFeedback] = useState<Record<string, { rating: "good" | "bad"; reason?: string }>>({});

  const [
    memory,
    setMemory,
  ] =
    useState<
      string[]
    >([]);

  const [
    misakiTodayMemory,
    setMisakiTodayMemory,
  ] =
    useState<
      MisakiTodayMemory
    >(
      createEmptyTodayMemory()
    );

  const [
    relationshipPoints,
    setRelationshipPoints,
  ] =
    useState(0);

  const [
    dailyUsage,
    setDailyUsage,
  ] =
    useState<
      DailyUsage
    >({
      date:
        getJapanDateKey(),

      count:
        0,
    });

  const [
    plan,
    setPlan,
  ] =
    useState<
      Plan
    >(
      "free"
    );

  const [
    accountLoaded,
    setAccountLoaded,
  ] =
    useState(
      false
    );

  const [
    showPremium,
    setShowPremium,
  ] =
    useState(
      false
    );

  const [
    showMemory,
    setShowMemory,
  ] =
    useState(
      false
    );

  const [
    showMenu,
    setShowMenu,
  ] =
    useState(
      false
    );

  useEffect(() => {
    if (recoveryCode !== "TEMPORARY_STATE_EXPIRED" || !recoveryOwner || showMenu) return;
    let active = true;
    const timer = window.setTimeout(() => {
      void openRecovery(recoveryCode, recoveryOwner, () => active).catch(() => {
        if (active) setSendError("新しい会話を開始できませんでした。もう一度開いてね。");
      });
    }, 5000);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [recoveryCode, recoveryOwner, showMenu]);

  const [
    loading,
    setLoading,
  ] =
    useState(
      false
    );

  const [
    waitingOnReply,
    setWaitingOnReply,
  ] =
    useState(
      false
    );

  const [
    sendError,
    setSendError,
  ] =
    useState(
      ""
    );

  const [hasPriorHistory, setHasPriorHistory] = useState<boolean | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);

  const [
    loaded,
    setLoaded,
  ] =
    useState(
      false
    );

  const [
    notificationPermission,
    setNotificationPermission,
  ] =
    useState<
      | "default"
      | "granted"
      | "denied"
      | "unsupported"
    >(
      "default"
    );

  const isPremium =
    plan ===
    "premium";

  const today =
    getJapanDateKey();

  const usageCountToday =
    dailyUsage.date ===
    today
      ? dailyUsage.count
      : 0;

  const freeRemaining =
    Math.max(
      0,
      FREE_DAILY_LIMIT -
        usageCountToday
    );

  const freeLimitReached =
    accountLoaded &&
    !isPremium &&
    usageCountToday >=
      FREE_DAILY_LIMIT;

  useEffect(
    () => {
      let active =
        true;

      async function loadEntitlement(
        userId:
          string
      ) {
        for (
          let attempt =
            0;
          attempt <
            5;
          attempt +=
            1
        ) {
          const {
            data,
            error,
          } =
            await supabase
              .from(
                "user_entitlements"
              )
              .select(
                "plan,premium_until"
              )
              .eq(
                "user_id",
                userId
              )
              .maybeSingle();

          if (
            error
          ) {
            throw error;
          }

          if (
            data
          ) {
            return isPremiumActive(
              data.plan,
              data.premium_until
            );
          }

          await new Promise(
            (
              resolve
            ) =>
              window.setTimeout(
                resolve,
                350
              )
          );
        }

        return false;
      }

      async function loadDailyUsage() {
        const {
          data,
          error,
        } =
          await supabase.rpc(
            "get_daily_message_usage"
          );

        if (
          error
        ) {
          throw error;
        }

        const usage =
          getFirstRpcRow<
            UsageRpcResult
          >(
            data
          );

        return {
          count:
            typeof usage
              ?.message_count ===
              "number"
              ? Math.max(
                  0,
                  Math.floor(
                    usage
                      .message_count
                  )
                )
              : 0,

          isPremium:
            usage
              ?.is_premium ===
            true,
        };
      }

      async function initializeAccount() {
        try {
          const {
            data:
              sessionData,
            error:
              sessionError,
          } =
            await supabase
              .auth
              .getSession();

          if (
            sessionError
          ) {
            throw sessionError;
          }

          let user =
            sessionData
              .session
              ?.user ??
            null;

          if (
            !user
          ) {
            const {
              data:
                signInData,
              error:
                signInError,
            } =
              await supabase
                .auth
                .signInAnonymously();

            if (
              signInError
            ) {
              throw signInError;
            }

            user =
              signInData
                .user ??
              null;
          }

          if (
            !user
          ) {
            throw new Error(
              "Supabase user was not created."
            );
          }

          const [
            entitlementPremium,
            usage,
          ] =
            await Promise
              .all([
                loadEntitlement(
                  user.id
                ),

                loadDailyUsage(),
              ]);

          if (
            !active
          ) {
            return;
          }

          const premium =
            entitlementPremium ||
            usage
              .isPremium;

          setPlan(
            premium
              ? "premium"
              : "free"
          );

          setDailyUsage({
            date:
              getJapanDateKey(),

            count:
              usage.count,
          });
        } catch (
          error
        ) {
          console.error(
            "Supabase account initialization failed:",
            error
          );

          if (
            active
          ) {
            setPlan(
              "free"
            );

            setDailyUsage({
              date:
                getJapanDateKey(),

              count:
                0,
            });
          }
        } finally {
          if (
            active
          ) {
            setAccountLoaded(
              true
            );
          }
        }
      }

      initializeAccount();

      return () => {
        active =
          false;
      };
    },
    []
  );

  useEffect(
    () => {
      if (
        !accountLoaded
      ) {
        return;
      }

      if (
        isPremium
      ) {
        setShowPremium(
          false
        );

        return;
      }

      if (
        usageCountToday >=
        FREE_DAILY_LIMIT
      ) {
        setShowPremium(
          true
        );
      }
    },
    [
      accountLoaded,
      isPremium,
      usageCountToday,
    ]
  );

  useEffect(
    () => {
      if (
        "serviceWorker" in
        navigator
      ) {
        navigator
          .serviceWorker
          .register(
            "/sw.js"
          )
          .then(
            (
              registration
            ) => {
              console.log(
                "Service Worker registered:",
                registration
              );
            }
          )
          .catch(
            (
              error
            ) => {
              console.error(
                "Service Worker registration failed:",
                error
              );
            }
          );
      }
    },
    []
  );

  useEffect(
    () => {
      if (
        !(
          "Notification" in
          window
        )
      ) {
        setNotificationPermission(
          "unsupported"
        );

        return;
      }

      setNotificationPermission(
        Notification
          .permission
      );
    },
    []
  );

  useEffect(() => {
    let active = true;
    function applyRoot(state: any) {
      if (!active || !state) return;
      if (Array.isArray(state.memory)) setMemory(state.memory);
      if (typeof state.relationshipPoints === "number") setRelationshipPoints(state.relationshipPoints);
      if (state.misakiTodayMemory) applyTodayMemory(state.misakiTodayMemory);
    }
    const receive = (event: Event) => applyRoot((event as CustomEvent).detail);
    const receiveHistory = (event: Event) => {
      const history = (event as CustomEvent).detail;
      if (active && Array.isArray(history)) setMessages(history.slice(-MAX_MESSAGES));
    };
    const receiveUsage = (event: Event) => applyApiUsage((event as CustomEvent).detail);
    window.addEventListener("misaki-root-state", receive);
    window.addEventListener("misaki-history-state", receiveHistory);
    window.addEventListener("misaki-usage-state", receiveUsage);
    // Only choose the placeholder here. The server supplies all displayed messages.
    try {
      const cachedHistory = localStorage.getItem(STORAGE_KEY);
      setHasPriorHistory(Boolean((cachedHistory && cachedHistory !== "[]") || sessionStorage.getItem("misaki-pending-chat-turn")));
    } catch {
      setHasPriorHistory(true);
    }
    async function load() {
      // Enable locally with sessionStorage.setItem("misaki-history-timing", "1").
      // Timings only: never log tokens, history, user IDs or temporary state.
      const urlDiagnostics = /(?:^|[?&])historyDiagnostics=1(?:&|$)/.test(window.location?.search ?? "");
      const timingEnabled = urlDiagnostics || sessionStorage.getItem("misaki-history-timing") === "1";
      if (active) setShowHistoryDiagnostics(urlDiagnostics);
      const nowMs = () => typeof performance !== "undefined" ? performance.now() : Date.now();
      const startedAt = timingEnabled ? nowMs() : 0;
      let previousAt = startedAt;
      const timings: Record<string, number> = {};
      const checkpoint = (name: string) => {
        if (!timingEnabled) return;
        const now = nowMs();
        timings[name] = Math.round(now - previousAt);
        previousAt = now;
      };
      try {
        // A full remount ends the previous page's in-flight UI send marker.
        sessionStorage.removeItem("misaki-chat-sending");
        // Do not display unverified caches or persist an empty error-state over them.
        const accessToken = await getAccessToken();
        checkpoint("accessTokenMs");
        const expectedOwner = localStorage.getItem(DEVICE_USER_KEY);
        const response = await fetch("/api/persona/history", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
          body: JSON.stringify({ action: "load", temporaryState: sessionStorage.getItem(TEMPORARY_STATE_KEY) }),
        });
        checkpoint("historyApiMs");
        if (timingEnabled) {
          const serverTiming = response.headers.get("Server-Timing");
          const duration = serverTiming?.match(/(?:^|,)\s*history;dur=([\d.]+)/)?.[1];
          if (duration) timings.historyServerLoadMs = Math.round(Number(duration));
          const authDuration = serverTiming?.match(/(?:^|,)\s*auth;dur=([\d.]+)/)?.[1];
          const requestDuration = serverTiming?.match(/(?:^|,)\s*request;dur=([\d.]+)/)?.[1];
          if (authDuration) timings.historyServerAuthMs = Math.round(Number(authDuration));
          if (requestDuration) timings.historyServerRequestMs = Math.round(Number(requestDuration));
        }
        if (!response.ok) {
          const result = await response.json().catch(() => null);
          if (active && temporaryStateMessage(response.status, result)) {
            setRecoveryOwner(expectedOwner);
            setRecoveryCode(result.code);
          }
          throw new Error(temporaryStateMessage(response.status, result) || maintenanceMessage(response.status, result) || "美咲の状態を読み込めませんでした。");
        }
        const state = await response.json();
        checkpoint("jsonParseMs");
        const { data: latest } = await supabase.auth.getSession();
        checkpoint("sessionVerificationMs");
        if (!active || latest.session?.user.id !== expectedOwner || localStorage.getItem(DEVICE_USER_KEY) !== expectedOwner) return;
        applyRoot(state);
        const pending = JSON.parse(sessionStorage.getItem("misaki-pending-chat-turn") || "null");
        if (typeof state.temporaryState === "string") sessionStorage.setItem(TEMPORARY_STATE_KEY, state.temporaryState);
        // Permanent history is canonical. Anonymous history remains a display cache.
        if (active && Array.isArray(state.history)) setMessages(state.history);
        for (const key of [MEMORY_KEY, RELATIONSHIP_KEY, MISAKI_TODAY_MEMORY_KEY]) localStorage.removeItem(key);
        if (isPendingReply(pending) && pending.owner === expectedOwner && active) {
          setPendingRecovery(true);
          const recovered = await tryPendingRecovery(pending, () => active);
          if (active && !recovered) {
            setMessage(pending.message);
            setSendError("前の返信を確認できていません。返信を確認するか、同じメッセージを再送してください。");
          }
        }
        if (active) { setRecoveryCode(null); setLoaded(true); }
        checkpoint("stateEnqueueMs");
        if (timingEnabled) {
          const summary = { ...timings, totalUntilStateEnqueueMs: Math.round(nowMs() - startedAt) };
          console.info("[misaki-history-timing]", summary);
          if (active && urlDiagnostics) setHistoryDiagnostics(summary);
        }
      } catch (error) {
        if (active) setSendError(error instanceof Error ? error.message : "状態を読み込めませんでした。");
      } finally {
        if (active) setHistoryLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
      window.removeEventListener("misaki-root-state", receive);
      window.removeEventListener("misaki-history-state", receiveHistory);
      window.removeEventListener("misaki-usage-state", receiveUsage);
    };
  }, []);

  useEffect(
    () => {
      if (
        !loaded
      ) {
        return;
      }

      try {
        const limitedMessages =
          messages
            .slice(
              -MAX_MESSAGES
            );

        localStorage
          .setItem(
            STORAGE_KEY,

            JSON.stringify(
              limitedMessages
            )
          );
      } catch (
        error
      ) {
        console.error(
          "Failed to save chat history:",
          error
        );
      }
    },
    [
      messages,
      loaded,
    ]
  );

  async function getAccessToken() {
    const {
      data,
      error,
    } =
      await supabase
        .auth
        .getSession();

    if (
      error
    ) {
      throw error;
    }

    const accessToken =
      data
        .session
        ?.access_token;

    if (
      !accessToken
    ) {
      throw new Error(
        "ログイン情報を確認できませんでした。ページを再読み込みしてね。"
      );
    }

    return accessToken;
  }

  function applyApiUsage(
    value:
      unknown
  ) {
    if (
      !value ||
      typeof value !==
        "object"
    ) {
      return;
    }

    const usage =
      value as
        ApiUsage;

    if (
      usage
        .isPremium ===
      true
    ) {
      setPlan(
        "premium"
      );
    }

    if (
      typeof usage
        .messageCount ===
        "number" &&
      Number.isFinite(
        usage
          .messageCount
      )
    ) {
      setDailyUsage({
        date:
          getJapanDateKey(),

        count:
          Math.max(
            0,

            Math.floor(
              usage
                .messageCount
            )
          ),
      });
    }
  }

  async function requestNotificationPermission() {
    if (
      !(
        "Notification" in
        window
      )
    ) {
      alert(
        "この環境では通知機能を利用できません。"
      );

      setNotificationPermission(
        "unsupported"
      );

      return;
    }

    if (
      !(
        "serviceWorker" in
        navigator
      )
    ) {
      alert(
        "この環境では通知機能を利用できません。"
      );

      setNotificationPermission(
        "unsupported"
      );

      return;
    }

    if (
      !(
        "PushManager" in
        window
      )
    ) {
      alert(
        "このブラウザはPush通知に対応していません。"
      );

      setNotificationPermission(
        "unsupported"
      );

      return;
    }

    try {
      await navigator
        .serviceWorker
        .ready;

      const permission =
        await Notification
          .requestPermission();

      setNotificationPermission(
        permission
      );

      if (
        permission ===
        "denied"
      ) {
        alert(
          "通知が許可されませんでした。端末の設定から美咲の通知を許可してください。"
        );

        return;
      }

      if (
        permission !==
        "granted"
      ) {
        return;
      }

      await registerPushSubscription();

      const accessToken =
        await getAccessToken();

      try {
        await sendTestPushNotification(
          accessToken
        );

        alert(
          "通知をONにしました。今、美咲からテスト通知を送ったよ。"
        );
      } catch (
        testError
      ) {
        console.error(
          "Test push notification failed:",
          testError
        );

        alert(
          "通知端末の登録はできました。テスト通知だけ送信できませんでした。"
        );
      }
    } catch (
      error
    ) {
      console.error(
        "Push notification setup error:",
        error
      );

      const errorMessage =
        error instanceof
        Error
          ? error.message
          : "通知の設定に失敗しました。";

      alert(
        errorMessage
      );
    }
  }

  async function changeStoredState(action: string, value?: string) {
    if (loading || sessionStorage.getItem("misaki-pending-chat-turn")) throw new Error("返信を確認してから変更してください。未受信の場合は再読み込みで確認できます。");
    const accessToken = await getAccessToken();
    const { data: owner } = await supabase.auth.getSession();
    const expectedOwner = owner.session?.user.id;
    const response = await fetch("/api/persona/history", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ action, value, requestId: crypto.randomUUID(), temporaryState: sessionStorage.getItem(TEMPORARY_STATE_KEY) }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(temporaryStateMessage(response.status, result) || maintenanceMessage(response.status, result) || "保存できませんでした。もう一度お試しください。");
    }
    const state = await response.json();
    const { data: latest } = await supabase.auth.getSession();
    if (!expectedOwner || latest.session?.user.id !== expectedOwner || localStorage.getItem(DEVICE_USER_KEY) !== expectedOwner) throw new Error("アカウントが変更されました。");
    if (Array.isArray(state.memory)) setMemory(state.memory);
    if (typeof state.temporaryState === "string") sessionStorage.setItem(TEMPORARY_STATE_KEY, state.temporaryState);
  }
  async function resetChat() {
    if (!window.confirm("美咲との会話履歴をリセットしますか？")) return;
    try {
      await changeStoredState("clearHistory");
      localStorage.removeItem(STORAGE_KEY); setMessages([]); setMessage(""); setShowMenu(false);
    } catch (error) { setSendError((error as Error).message); }
  }
  async function deleteMemory(index: number) {
    if (!window.confirm("この記憶を美咲から削除しますか？")) return;
    try { await changeStoredState("deleteMemory", memory[index]); }
    catch (error) { setSendError((error as Error).message); }
  }
  async function resetMemory() {
    if (!memory.length || !window.confirm("美咲の長期記憶をすべて削除しますか？\n会話履歴は残ります。")) return;
    try { await changeStoredState("clearMemory"); }
    catch (error) { setSendError((error as Error).message); }
  }

  function openPremium() {
    if (
      isPremium
    ) {
      return;
    }

    setShowPremium(
      true
    );
  }

  function startPremium() {
    alert(
      "プレミアム決済は次の工程で接続します。今はまだ料金は発生しません。"
    );
  }

  function applyTodayMemory(
    value:
      unknown
  ) {
    if (
      !value ||
      typeof value !==
        "object"
    ) {
      return;
    }

    const data =
      value as {
        date?:
          unknown;

        items?:
          unknown;
      };

    const currentDate =
      getJapanDateKey();

    if (
      data.date !==
        currentDate ||
      !Array.isArray(
        data.items
      )
    ) {
      return;
    }

    const items =
      data
        .items
        .filter(
          (
            item:
              unknown
          ) =>
            typeof item ===
              "string" &&
            item
              .trim()
              .length >
              0
        )
        .map(
          (
            item
          ) =>
            (
              item as string
            )
              .trim()
        )
        .slice(
          -12
        );

    setMisakiTodayMemory({
      date:
        currentDate,

      items:
        Array.from(
          new Set(
            items
          )
        ),
    });
  }

  const sendInFlight = useRef(false);

  async function tryPendingRecovery(pending: PendingReply, mounted = () => true): Promise<boolean> {
    const stillCurrent = async () => {
      if (!mounted() || localStorage.getItem(DEVICE_USER_KEY) !== pending.owner) return false;
      const raw = JSON.parse(sessionStorage.getItem("misaki-pending-chat-turn") || "null");
      if (!isPendingReply(raw) || raw.owner !== pending.owner || raw.requestId !== pending.requestId ||
        raw.message !== pending.message || raw.temporaryState !== pending.temporaryState) return false;
      const { data } = await supabase.auth.getSession();
      return mounted() && data.session?.user.id === pending.owner &&
        localStorage.getItem(DEVICE_USER_KEY) === pending.owner;
    };
    try {
      const state = await recoverWithBoundedChecks(async () => {
        const { data } = await supabase.auth.getSession();
        if (!data.session || data.session.user.id !== pending.owner) return null;
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 6000);
        try {
          const response = await fetch("/api/persona/history", {
            method: "POST", signal: controller.signal,
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
            body: JSON.stringify({ action: "recoverPending", pending }),
          });
          if (!response.ok) return null;
          const result = await response.json();
          return result.recoveredTurn === true && hasSavedReply(result.history, pending) &&
            (!data.session.user.is_anonymous || typeof result.temporaryState === "string") ? result : null;
        } finally { window.clearTimeout(timer); }
      }, stillCurrent);
      if (!state || !await stillCurrent()) return false;
      // Canonical history replaces the optimistic pair, rather than appending
      // another reply. Refresh the current day's quota, not the old receipt.
      const usageDate = getJapanDateKey();
      const usage = await Promise.race([
        Promise.resolve(supabase.rpc("get_daily_message_usage")).catch(() => null),
        new Promise<null>(resolve => window.setTimeout(() => resolve(null), 3000)),
      ]);
      if (!await stillCurrent()) return false;
      if (typeof state.temporaryState === "string") sessionStorage.setItem(TEMPORARY_STATE_KEY, state.temporaryState);
      if (Array.isArray(state.memory)) setMemory(state.memory);
      if (typeof state.relationshipPoints === "number") setRelationshipPoints(state.relationshipPoints);
      applyTodayMemory(state.misakiTodayMemory);
      setMessages(state.history.slice(-MAX_MESSAGES));
      if (usage && !usage.error && usageDate === getJapanDateKey()) {
        const row = getFirstRpcRow<UsageRpcResult>(usage.data);
        if (row) applyApiUsage({ messageCount: row.message_count, remaining: row.remaining, isPremium: row.is_premium });
      }
      sessionStorage.removeItem("misaki-pending-chat-turn");
      setPendingRecovery(false);
      setMessage(current => current === pending.message ? "" : current);
      setSendError("");
      return true;
    } catch { return false; }
  }

  async function checkPendingReply() {
    if (sendInFlight.current || loading || !loaded || !accountLoaded) return;
    sendInFlight.current = true;
    setLoading(true);
    try {
      const pending = JSON.parse(sessionStorage.getItem("misaki-pending-chat-turn") || "null");
      if (!isPendingReply(pending) || !await tryPendingRecovery(pending)) {
        setSendError("前の返信はまだ確認できません。通信が戻ってから返信を確認してください。");
      }
    } finally {
      sendInFlight.current = false;
      setLoading(false);
    }
  }

  async function sendMessage() {
    const text =
      message
        .trim();

    if (
      !text ||
      sendInFlight.current ||
      loading ||
      !accountLoaded || !loaded
    ) {
      return;
    }

    const currentDate =
      getJapanDateKey();


    sendInFlight.current = true;
    setLoading(
      true
    );

    setSendError(
      ""
    );

    setWaitingOnReply(false);

    let receivedResponse = false;
    let activeRequestId: string | null = null;
    let activePending: PendingReply | null = null;
    try {
      const accessToken = await getAccessToken();
      const { data: sessionData } = await supabase.auth.getSession();
      const expectedOwner = sessionData.session?.user.id;
      const expectedAnonymous = sessionData.session?.user.is_anonymous === true;
      const pending = JSON.parse(sessionStorage.getItem("misaki-pending-chat-turn") || "null");
      if (pending?.owner === expectedOwner && pending.message !== text) throw new Error("前の返信を確認できていません。同じメッセージを再送するか、再読み込みで確認してください。");
      const reuse = isPendingReply(pending) && pending.message === text && pending.owner === expectedOwner;
      if (reuse && await tryPendingRecovery(pending)) return;
      // Only an exact pending turn may be checked at the quota limit. A
      // recovery miss must not enter generation at the limit.
      if (!isPremium && usageCountToday >= FREE_DAILY_LIMIT) {
        if (!reuse) setShowPremium(true);
        else setSendError("前の返信をまだ確認できません。追加消費なしで返信を確認できます。");
        return;
      }
      if (!expectedOwner) throw new Error("アカウントを確認できませんでした。");
      const requestId = reuse ? pending.requestId : crypto.randomUUID();
      activeRequestId = requestId;
      const temporaryState = reuse ? pending.temporaryState : sessionStorage.getItem(TEMPORARY_STATE_KEY);
      activePending = { requestId, message: text, owner: expectedOwner, temporaryState };
      sessionStorage.setItem("misaki-pending-chat-turn", JSON.stringify(activePending));
      setPendingRecovery(true);
      sessionStorage.setItem("misaki-chat-sending", requestId);

      const userMessage:
        ChatMessage = {
          role:
            "user",

          text, requestId,
        };

      const newMessages =
        [
          ...messages,
          ...(reuse && messages.some(item => item.requestId === requestId) ? [] : [userMessage]),
        ]
          .slice(
            -MAX_MESSAGES
          );

      setMessages(
        newMessages
      );

      setMessage(
        ""
      );


      const currentTime =
        getJapanCurrentTime();

      const todayMemoryForRequest =
        misakiTodayMemory
          .date ===
          currentDate
          ? misakiTodayMemory
          : {
              date:
                currentDate,

              items:
                [],
            };

      const res =
        await fetch(
          "/api/chat",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",

              Authorization:
                `Bearer ${accessToken}`,
            },

            body:
              JSON.stringify({
                message:
                  text,

                history:
                  messages
                    .slice(
                      -MAX_MESSAGES
                    ),

                memory,

                misakiTodayMemory:
                  todayMemoryForRequest,

                currentTime,

                requestId,
                temporaryState,
              }),
          }
        );

      const data = await res.json();
      if (res.ok && (typeof data?.reply !== "string" || !data.reply.trim() || data.requestId !== requestId)) {
        throw new Error("返信の受信を確認できませんでした。");
      }
      const { data: latest } = await supabase.auth.getSession();
      if (latest.session?.user.id !== expectedOwner && !(expectedAnonymous && latest.session?.user.is_anonymous)) return;
      receivedResponse = true;
      const maintenance = maintenanceMessage(res.status, data);
      if (maintenance) {
        setSendError(maintenance);
        // A retry may have committed before its response was lost. Keep its
        // recovery marker and history until the server can confirm the result.
        receivedResponse = !reuse;
        if (!reuse) setMessages(prev => prev.filter(item => item.requestId !== requestId));
        setMessage(text);
        return;
      }
      // A gateway or transport failure can arrive after the turn was saved.
      if (res.status >= 500 && data?.code !== "REPLY_NOT_SAVED") receivedResponse = false;
      if (receivedResponse) { sessionStorage.removeItem("misaki-pending-chat-turn"); setPendingRecovery(false); }

      applyApiUsage(
        data?.usage
      );

      if (
        res.status ===
        429
      ) {
        setShowPremium(
          true
        );

        setMessages(
          (
            prev
          ) =>
            prev
              .filter(
                (
                  item,
                  index
                ) =>
                  !(
                    index ===
                      prev.length -
                        1 &&
                    item.role ===
                      "user" &&
                    item.text ===
                      text
                  )
              )
        );

        return;
      }

      if (
        !res.ok
      ) {
        throw new Error(
          data?.error ||
            "通信に失敗しました"
        );
      }

      if (
        Array.isArray(
          data.memory
        )
      ) {
        setMemory(
          data.memory
            .filter(
              (
                item:
                  unknown
              ) =>
                typeof item ===
                "string"
            )
        );
      }

      applyTodayMemory(
        data
          .misakiTodayMemory
      );

      if (typeof data.relationshipPoints === "number") setRelationshipPoints(data.relationshipPoints);
      if (typeof data.temporaryState === "string") sessionStorage.setItem(TEMPORARY_STATE_KEY, data.temporaryState);

      setMessages(
        (
          prev
        ) =>
          [
            ...prev,

            {
              role:
                "misaki" as const,

              text:
                data.reply ||
                "返事を取得できませんでした。",
              requestId,
            },
          ]
            .slice(
              -MAX_MESSAGES
            )
      );
    } catch (
      error:
        any
    ) {
      console.error(
        "Chat message error:",
        error
      );

      if (!receivedResponse && activePending && await tryPendingRecovery(activePending)) return;
      if (activeRequestId) {
        setMessage(text);
        if (receivedResponse) setMessages(prev => prev.filter(item => item.requestId !== activeRequestId));
      }

      setSendError(
        error instanceof Error &&
        error.message
          ? error.message
          : "返事を受け取れませんでした。もう一度送ってみてね。"
      );
    } finally {
      if (receivedResponse && JSON.parse(sessionStorage.getItem("misaki-pending-chat-turn") || "null")?.requestId === activeRequestId) {
        sessionStorage.removeItem("misaki-pending-chat-turn");
        setPendingRecovery(false);
      }
      if (sessionStorage.getItem("misaki-chat-sending") === activeRequestId) sessionStorage.removeItem("misaki-chat-sending");
      
      sendInFlight.current = false;
      setWaitingOnReply(false);
      setLoading(
        false
      );
    }
  }

  async function rateReply(requestId: string, rating: "good" | "bad", reason?: string) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return;
    const previous = replyFeedback[requestId];
    setReplyFeedback(prev => ({ ...prev, [requestId]: { rating, ...(reason ? { reason } : {}) } }));
    try {
      const response = await fetch("/api/feedback/reply", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ requestId, rating, reason }),
      });
      if (!response.ok) throw new Error("feedback failed");
    } catch {
      setReplyFeedback(prev => { const next = { ...prev }; if (previous) next[requestId] = previous; else delete next[requestId]; return next; });
    }
  }

  return (
    <main
      className="shell"
    >
      {/* =========================
          BRAND HEADER
      ========================== */}

      <header
        className="misakiChatHeader"
      >
        <a
          href="/"
          className="misakiHeaderProfile"
          aria-label="美咲のトップページへ"
        >
          <div
            className="avatar"
          >
            <img
              src="/icon-192.png"
              alt="美咲"
            />
          </div>

          <div
            className="misakiHeaderText"
          >
            <div
              className="misakiNameRow"
            >
              <h1>
                美咲
              </h1>

              <span
                className="misakiAge"
              >
                38
              </span>
            </div>

            <p>
              日常に、もうひとつの会話を。
            </p>
          </div>
        </a>

        <div
          className="misakiHeaderRight"
        >
          {notificationPermission ===
            "granted" && (
            <span
              className="notificationDot"
              title="通知ON"
            />
          )}

          <button
            className="menuButton"
            onClick={() =>
              setShowMenu(
                (
                  prev
                ) =>
                  !prev
              )
            }
            aria-label="メニュー"
            aria-expanded={
              showMenu
            }
          >
            <span />
            <span />
            <span />
          </button>
        </div>

        {showMenu && (
          <>
            <button
              className="menuBackdrop"
              aria-label="メニューを閉じる"
              onClick={() =>
                setShowMenu(
                  false
                )
              }
            />

            <div
              className="misakiMenu"
            >
              <div
                className="misakiMenuTop"
              >
                <span
                  className="misakiMenuTitle"
                >
                  美咲
                </span>

                <span
                  className="misakiMenuSignature"
                >
                  Misaki
                </span>
              </div>

              {notificationPermission !==
                "granted" &&
                notificationPermission !==
                  "unsupported" && (
                <button
                  className="menuItem"
                  onClick={
                    async () => {
                      await requestNotificationPermission();

                      setShowMenu(
                        false
                      );
                    }
                  }
                  disabled={
                    loading
                  }
                >
                  <span
                    className="menuIcon"
                  >
                    ♡
                  </span>

                  <span>
                    <strong>
                      通知をON
                    </strong>

                    <small>
                      美咲からのメッセージを受け取る
                    </small>
                  </span>
                </button>
              )}

              {notificationPermission ===
                "granted" && (
                <div
                  className="menuItem menuItemStatic"
                >
                  <span
                    className="menuIcon"
                  >
                    ♡
                  </span>

                  <span>
                    <strong>
                      通知ON
                    </strong>

                    <small>
                      美咲からの通知を受け取れます
                    </small>
                  </span>
                </div>
              )}

              <button
                className="menuItem"
                onClick={() => {
                  setShowMemory(
                    (
                      prev
                    ) =>
                      !prev
                  );

                  setShowMenu(
                    false
                  );
                }}
                disabled={
                  loading
                }
              >
                <span
                  className="menuIcon"
                >
                  ◌
                </span>

                <span>
                  <strong>
                    美咲の記憶
                  </strong>

                  <small>
                    覚えていることを見る
                  </small>
                </span>
              </button>

              <button
                className="menuItem"
                onClick={() => {
                  setShowMenu(
                    false
                  );

                  resetChat();
                }}
                disabled={
                  loading
                }
              >
                <span
                  className="menuIcon"
                >
                  ↻
                </span>

                <span>
                  <strong>
                    会話をリセット
                  </strong>

                  <small>
                    今までのチャットだけを消す
                  </small>
                </span>
              </button>

              <a
                href="/"
                className="menuItem"
              >
                <span
                  className="menuIcon"
                >
                  ←
                </span>

                <span>
                  <strong>
                    美咲のページへ
                  </strong>

                  <small>
                    トップページに戻る
                  </small>
                </span>
              </a>
            </div>
          </>
        )}
      </header>

      {/* =========================
          MEMORY
      ========================== */}

      {showMemory && (
        <section
          className="memoryPanel"
        >
          <div
            className="memoryPanelHeader"
          >
            <div>
              <span
                className="memoryEyebrow"
              >
                MEMORY
              </span>

              <h2>
                美咲が覚えていること
              </h2>
            </div>

            <button
              className="panelClose"
              onClick={() =>
                setShowMemory(
                  false
                )
              }
              aria-label="閉じる"
            >
              ×
            </button>
          </div>

          {memory.length ===
          0 ? (
            <div
              className="emptyMemory"
            >
              <span
                className="emptyMemoryHeart"
              >
                ♡
              </span>

              <p>
                まだ覚えていることはないよ。
              </p>

              <small>
                話していくうちに、
                少しずつ増えていきます。
              </small>
            </div>
          ) : (
            <>
              <div
                className="memoryList"
              >
                {memory.map(
                  (
                    item,
                    index
                  ) => (
                    <div
                      key={`${item}-${index}`}
                      className="memoryItem"
                    >
                      <span
                        className="memoryBullet"
                      >
                        ♡
                      </span>

                      <div
                        className="memoryText"
                      >
                        {item}
                      </div>

                      <button
                        className="memoryDelete"
                        onClick={() =>
                          deleteMemory(
                            index
                          )
                        }
                      >
                        ×
                      </button>
                    </div>
                  )
                )}
              </div>

              <button
                className="resetMemoryButton"
                onClick={
                  resetMemory
                }
              >
                すべての記憶を削除
              </button>
            </>
          )}
        </section>
      )}

      {/* =========================
          PLAN
      ========================== */}

      <section
        className="planBar"
      >
        <div
          className="planStatus"
        >
          <span
            className={`planDot ${
              isPremium
                ? "premium"
                : ""
            }`}
          />

          <span>
            {!accountLoaded
              ? "プラン確認中..."
              : isPremium
                ? "美咲プレミアム"
                : `無料版・今日あと${freeRemaining}回`}
          </span>
        </div>

        {!isPremium && (
          <button
            className="premiumLink"
            onClick={
              openPremium
            }
          >
            プレミアム
          </button>
        )}
      </section>

      {/* =========================
          PREMIUM
      ========================== */}

      {showPremium &&
        !isPremium && (
          <section
            className="premiumPanel"
          >
            <div
              className="premiumPanelTop"
            >
              <div>
                <p
                  className="premiumEyebrow"
                >
                  MISAKI PREMIUM
                </p>

                <h2>
                  もっと、
                  <br />
                  美咲と話したい日に。
                </h2>
              </div>

              <button
                className="panelClose"
                onClick={() =>
                  setShowPremium(
                    false
                  )
                }
              >
                ×
              </button>
            </div>

            <p
              className="premiumDescription"
            >
              会話回数を気にせず、
              美咲との毎日の続きを
              楽しめるようにするプランです。
            </p>

            {freeLimitReached && (
              <div
                className="premiumLimitMessage"
              >
                今日は無料分の20回まで話したよ。
              </div>
            )}

            <button
              className="premiumButton"
              onClick={
                startPremium
              }
            >
              プレミアムを始める
            </button>

            <p
              className="premiumNote"
            >
              現在はテスト中のため、
              まだ料金は発生しません。
            </p>
          </section>
        )}

      {/* =========================
          CHAT
      ========================== */}

      <section
        className="chat"
      >
        {messages.length === 0 && !sendError && !loading && (historyLoading ? hasPriorHistory === false : loaded) && (
          <div className="emptyConversation">
            <img src="/icon-192.png" alt="" />
            <p>なんでもない話でいいよ。</p>
            <span>Misaki</span>
          </div>
        )}
        {messages.length === 0 && historyLoading && hasPriorHistory === true && (
          <div className="emptyConversation" role="status">
            <div className="historyLoadingSpinner" aria-hidden="true" />
            <p>会話を読み込み中…</p>
          </div>
        )}

        {messages.map(
          (
            item,
            index
          ) => (
            <div key={index} className="messageWithFeedback">
              <div className={`bubble ${item.role === "user" ? "user" : ""}`}>
                {item.text}
              </div>
              {item.role === "misaki" && item.requestId && (
                <div className="replyFeedback" aria-label="この返事を評価">
                  <button type="button" className={replyFeedback[item.requestId]?.rating === "good" ? "selected" : ""}
                    onClick={() => rateReply(item.requestId!, "good")} aria-label="いい返事" title="いい返事">👍</button>
                  <button type="button" className={replyFeedback[item.requestId]?.rating === "bad" ? "selected" : ""}
                    onClick={() => rateReply(item.requestId!, "bad")} aria-label="よくない返事" title="よくない返事">👎</button>
                  {replyFeedback[item.requestId]?.rating === "bad" && (
                    <select aria-label="よくなかった理由" value={replyFeedback[item.requestId]?.reason ?? ""}
                      onChange={event => rateReply(item.requestId!, "bad", event.target.value || undefined)}>
                      <option value="">理由は任意</option><option value="unnatural">不自然</option>
                      <option value="too_cold">冷たすぎる</option><option value="distance_wrong">距離感がおかしい</option>
                      <option value="forgot_context">前の話を忘れてる</option><option value="repetitive">同じことを繰り返す</option>
                      <option value="other">その他</option>
                    </select>
                  )}
                </div>
              )}
            </div>
          )
        )}

        {loading && (
          <div className="bubble typingBubble">
            {waitingOnReply ? (
              <span className="waitingReplyText">美咲ちゃん、ちょっと忙しそう…🤭 少し待ってね</span>
            ) : (
              <><span /><span /><span /></>
            )}
          </div>
        )}

        {sendError && !loading && (
          <div
            className="sendError"
            role="status"
          >
            {sendError}
          </div>
        )}
        {pendingRecovery && loaded && accountLoaded && !loading && (
          <button type="button" onClick={checkPendingReply}>前の返信を確認する（追加消費なし）</button>
        )}
        {sendError && message.trim() && loaded && accountLoaded && !loading && !freeLimitReached && (
          <button type="button" onClick={sendMessage}>もう一度送る</button>
        )}
        {recoveryCode === "TEMPORARY_STATE_UNVERIFIABLE" && <button type="button" disabled={recoveryStarting} onClick={beginIndependentConversation}>
          古い状態を残して、独立した新しい会話を始める
        </button>}
      </section>

      {/* =========================
          INPUT
      ========================== */}

      <section
        className="inputArea"
      >
        <input
          value={
            message
          }
          onChange={(
            e
          ) =>
            setMessage(
              e.target
                .value
            )
          }
          onKeyDown={(
            e
          ) => {
            if (
              e.key ===
              "Enter"
            ) {
              sendMessage();
            }
          }}
          placeholder={
            !accountLoaded
              ? "準備中..."
              : freeLimitReached
                ? "今日は無料分を使い切りました"
                : "美咲に話しかける..."
          }
          disabled={
            loading ||
            !accountLoaded || !loaded ||
            freeLimitReached
          }
        />

        <button
          className="sendButton"
          aria-label={
            freeLimitReached
              ? "続きを話す"
              : "送信"
          }
          onClick={
            freeLimitReached
              ? openPremium
              : sendMessage
          }
          disabled={
            loading ||
            !accountLoaded || !loaded
          }
        >
          {!accountLoaded
            ? "…"
            : loading
              ? "…"
              : freeLimitReached
                ? "続き"
                : "↑"}
        </button>
      </section>

      {/* =========================
          PAGE-SPECIFIC STYLE
      ========================== */}

      <style jsx>{`
        .messageWithFeedback { display: flex; flex-direction: column; align-items: flex-start; }
        .messageWithFeedback:has(.bubble.user) { align-items: flex-end; }
        .replyFeedback { display: flex; align-items: center; gap: 4px; margin: 3px 0 8px 8px; min-height: 24px; }
        .replyFeedback button { border: 0; background: transparent; opacity: .42; padding: 2px 4px; cursor: pointer; font-size: 14px; }
        .replyFeedback button.selected { opacity: 1; }
        .replyFeedback select { border: 0; background: transparent; font-size: 11px; opacity: .7; max-width: 145px; }

        .misakiChatHeader {
          position: sticky;
          top: 0;
          z-index: 50;
          min-height: 78px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding:
            calc(
              10px +
              env(
                safe-area-inset-top
              )
            )
            14px
            10px;
          background:
            rgba(
              255,
              250,
              250,
              0.95
            );
          border-bottom:
            1px solid
            rgba(
              108,
              92,
              98,
              0.08
            );
          box-shadow:
            0 5px 24px
            rgba(
              82,
              55,
              64,
              0.055
            );
          backdrop-filter:
            blur(
              18px
            );
          -webkit-backdrop-filter:
            blur(
              18px
            );
        }

        .misakiHeaderProfile {
          min-width: 0;
          display: flex;
          align-items: center;
          gap: 11px;
          color: inherit;
          text-decoration:
            none;
        }

        .misakiHeaderText {
          min-width: 0;
        }

        .misakiNameRow {
          display: flex;
          align-items:
            center;
          gap: 7px;
        }

        .misakiNameRow h1 {
          margin: 0;
          color:
            #49383e;
          font-size:
            18px;
          line-height:
            1.15;
          font-weight:
            800;
          letter-spacing:
            0.05em;
        }

        .misakiAge {
          min-width:
            25px;
          height:
            18px;
          display:
            inline-flex;
          align-items:
            center;
          justify-content:
            center;
          border-radius:
            999px;
          background:
            #ffd5de;
          color:
            #a45365;
          font-size:
            9px;
          font-weight:
            700;
        }

        .misakiHeaderText p {
          margin:
            4px 0 0;
          color:
            #9a8b90;
          font-size:
            10px;
          white-space:
            nowrap;
        }

        .misakiHeaderRight {
          display:
            flex;
          align-items:
            center;
          gap:
            9px;
        }

        .notificationDot {
          width:
            7px;
          height:
            7px;
          border-radius:
            50%;
          background:
            #ff6680;
          box-shadow:
            0 0 0 4px
            rgba(
              255,
              102,
              128,
              0.1
            );
        }

        .menuButton {
          width:
            40px;
          height:
            40px;
          padding:
            0;
          border:
            0;
          border-radius:
            50%;
          background:
            rgba(
              248,
              239,
              234,
              0.9
            );
          display:
            flex;
          flex-direction:
            column;
          align-items:
            center;
          justify-content:
            center;
          gap:
            3px;
          cursor:
            pointer;
        }

        .menuButton span {
          width:
            4px;
          height:
            4px;
          border-radius:
            50%;
          background:
            #6c5c62;
        }

        .menuBackdrop {
          position:
            fixed;
          inset:
            0;
          z-index:
            70;
          padding:
            0;
          border:
            0;
          background:
            rgba(
              54,
              38,
              44,
              0.12
            );
          backdrop-filter:
            blur(
              2px
            );
          -webkit-backdrop-filter:
            blur(
              2px
            );
        }

        .misakiMenu {
          position:
            absolute;
          z-index:
            80;
          top:
            calc(
              64px +
              env(
                safe-area-inset-top
              )
            );
          right:
            12px;
          width:
            285px;
          overflow:
            hidden;
          border:
            1px solid
            rgba(
              108,
              92,
              98,
              0.08
            );
          border-radius:
            23px;
          background:
            rgba(
              255,
              250,
              250,
              0.99
            );
          box-shadow:
            0 24px
            60px
            rgba(
              67,
              44,
              52,
              0.18
            );
        }

        .misakiMenuTop {
          padding:
            17px
            18px
            13px;
          display:
            flex;
          align-items:
            center;
          justify-content:
            space-between;
          border-bottom:
            1px solid
            rgba(
              108,
              92,
              98,
              0.07
            );
        }

        .misakiMenuTitle {
          color:
            #49383e;
          font-size:
            13px;
          font-weight:
            800;
        }

        .misakiMenuSignature {
          color:
            #ff6680;
          font-family:
            "Bradley Hand",
            "Segoe Script",
            cursive;
          font-size:
            17px;
          transform:
            rotate(
              -4deg
            );
        }

        .menuItem {
          width:
            100%;
          min-height:
            59px;
          display:
            flex;
          align-items:
            center;
          gap:
            12px;
          padding:
            10px
            16px;
          border:
            0;
          border-bottom:
            1px solid
            rgba(
              108,
              92,
              98,
              0.055
            );
          background:
            transparent;
          color:
            #6c5c62;
          text-align:
            left;
          text-decoration:
            none;
          cursor:
            pointer;
        }

        .menuItem:last-child {
          border-bottom:
            0;
        }

        .menuItem:active {
          background:
            rgba(
              255,
              213,
              222,
              0.18
            );
        }

        .menuItemStatic {
          cursor:
            default;
        }

        .menuIcon {
          width:
            31px;
          height:
            31px;
          flex:
            0 0 31px;
          display:
            flex;
          align-items:
            center;
          justify-content:
            center;
          border-radius:
            50%;
          background:
            #fff0f3;
          color:
            #e95872;
          font-size:
            15px;
        }

        .menuItem strong {
          display:
            block;
          color:
            #55454b;
          font-size:
            13px;
          font-weight:
            700;
        }

        .menuItem small {
          display:
            block;
          margin-top:
            3px;
          color:
            #a09297;
          font-size:
            9px;
          line-height:
            1.35;
        }

        .memoryPanel,
        .premiumPanel {
          margin:
            12px
            12px
            5px;
          padding:
            18px;
          border:
            1px solid
            rgba(
              108,
              92,
              98,
              0.06
            );
          border-radius:
            22px;
          background:
            rgba(
              255,
              255,
              255,
              0.91
            );
          box-shadow:
            0 13px
            35px
            rgba(
              75,
              52,
              60,
              0.07
            );
        }

        .memoryPanelHeader,
        .premiumPanelTop {
          display:
            flex;
          align-items:
            flex-start;
          justify-content:
            space-between;
          gap:
            15px;
        }

        .memoryEyebrow,
        .premiumEyebrow {
          display:
            block;
          margin:
            0 0 5px;
          color:
            #ff6680;
          font-size:
            8px;
          line-height:
            1;
          font-weight:
            900;
          letter-spacing:
            0.18em;
        }

        .memoryPanel h2,
        .premiumPanel h2 {
          margin:
            0;
          color:
            #49383e;
          font-size:
            17px;
          line-height:
            1.45;
        }

        .panelClose {
          width:
            32px;
          height:
            32px;
          flex:
            0 0 32px;
          border:
            0;
          border-radius:
            50%;
          background:
            #f8efea;
          color:
            #85757b;
          font-size:
            18px;
          cursor:
            pointer;
        }

        .emptyMemory {
          padding:
            30px
            10px
            16px;
          text-align:
            center;
        }

        .emptyMemoryHeart {
          display:
            block;
          color:
            #ff9eaf;
          font-size:
            25px;
        }

        .emptyMemory p {
          margin:
            10px
            0 0;
          color:
            #66565c;
          font-size:
            13px;
        }

        .emptyMemory small {
          display:
            block;
          margin-top:
            5px;
          color:
            #a09297;
          font-size:
            9px;
        }

        .memoryList {
          margin-top:
            15px;
          display:
            flex;
          flex-direction:
            column;
          gap:
            8px;
        }

        .memoryItem {
          display:
            flex;
          align-items:
            center;
          gap:
            9px;
          padding:
            11px
            10px;
          border-radius:
            13px;
          background:
            #fff7f8;
        }

        .memoryBullet {
          flex:
            0 0 auto;
          color:
            #ff8195;
          font-size:
            13px;
        }

        .memoryText {
          flex:
            1;
          min-width:
            0;
          color:
            #67575d;
          font-size:
            12px;
          line-height:
            1.55;
        }

        .memoryDelete {
          width:
            25px;
          height:
            25px;
          flex:
            0 0 auto;
          border:
            0;
          border-radius:
            50%;
          background:
            transparent;
          color:
            #ab9ca1;
          cursor:
            pointer;
        }

        .resetMemoryButton {
          margin-top:
            15px;
          padding:
            0;
          border:
            0;
          background:
            transparent;
          color:
            #a09297;
          font-size:
            10px;
          text-decoration:
            underline;
          cursor:
            pointer;
        }

        .planBar {
          margin:
            7px
            14px
            5px;
          display:
            flex;
          align-items:
            center;
          justify-content:
            space-between;
          gap:
            10px;
          color:
            #96878c;
          font-size:
            10px;
        }

        .planStatus {
          display:
            flex;
          align-items:
            center;
          gap:
            6px;
        }

        .planDot {
          width:
            5px;
          height:
            5px;
          border-radius:
            50%;
          background:
            #d0c4c7;
        }

        .planDot.premium {
          background:
            #ff6680;
          box-shadow:
            0 0 0 3px
            rgba(
              255,
              102,
              128,
              0.1
            );
        }

        .premiumLink {
          padding:
            0;
          border:
            0;
          background:
            transparent;
          color:
            #e95872;
          font-size:
            10px;
          font-weight:
            700;
          cursor:
            pointer;
        }

        .premiumDescription {
          margin:
            14px
            0 0;
          color:
            #78686e;
          font-size:
            12px;
          line-height:
            1.75;
        }

        .premiumLimitMessage {
          margin-top:
            14px;
          padding:
            10px
            12px;
          border-radius:
            12px;
          background:
            #fff0f3;
          color:
            #a35364;
          font-size:
            11px;
          font-weight:
            700;
        }

        .premiumButton {
          width:
            100%;
          margin-top:
            16px;
          padding:
            13px
            15px;
          border:
            0;
          border-radius:
            15px;
          background:
            #ff6680;
          color:
            white;
          font-size:
            14px;
          font-weight:
            800;
          box-shadow:
            0 10px
            23px
            rgba(
              255,
              102,
              128,
              0.2
            );
          cursor:
            pointer;
        }

        .premiumNote {
          margin:
            9px
            0 0;
          color:
            #a6989d;
          text-align:
            center;
          font-size:
            9px;
        }

        .emptyConversation {
          margin:
            auto;
          padding:
            40px
            20px
            90px;
          text-align:
            center;
        }

        .emptyConversation img {
          width: 69px; height: 69px; margin: 0 auto;
          border: 3px solid white; border-radius: 50%;
          box-shadow: 0 9px 25px rgba(92, 61, 72, 0.12);
        }
        .emptyConversation span {
          display: inline-block; margin-top: 7px; color: #ff6680;
          font-family: "Bradley Hand", "Segoe Script", cursive;
          font-size: 17px; transform: rotate(-4deg);
        }
        .emptyConversation p {
          margin:
            17px
            0 0;
          color:
            #78656d;
          font-family:
            "Bradley Hand",
            "Segoe Script",
            "Hiragino Sans",
            sans-serif;
          font-size:
            16px;
          letter-spacing:
            0.03em;
        }

        .sendError {
          align-self:
            center;
          max-width:
            88%;
          margin:
            4px auto 0;
          padding:
            8px 12px;
          border:
            1px solid
            rgba(
              180,
              116,
              130,
              0.12
            );
          border-radius:
            12px;
          background:
            rgba(
              255,
              255,
              255,
              0.75
            );
          color:
            #9a6f78;
          font-size:
            10px;
          line-height:
            1.5;
          text-align:
            center;
        }


        .sendButton {
          width:
            43px !important;
          min-width:
            43px !important;
          padding:
            0 !important;
          font-size:
            17px !important;
        }

        @media (
          max-width:
            390px
        ) {
          .misakiChatHeader {
            padding-left:
              11px;
            padding-right:
              11px;
          }

          .misakiHeaderText p {
            font-size:
              9px;
          }

          .misakiMenu {
            right:
              8px;
            width:
              calc(
                100vw -
                16px
              );
            max-width:
              285px;
          }
        }
      `}</style>
      {showHistoryDiagnostics && (
        <aside aria-label="履歴読み込み診断" style={{ position: "fixed", bottom: 12, left: 12, right: 12, zIndex: 9999, maxHeight: "45vh", overflow: "auto", padding: 14, borderRadius: 12, background: "#fff", color: "#333", boxShadow: "0 2px 16px #0004", fontSize: 12 }}>
          <strong>履歴読み込み診断（ミリ秒）</strong>
          <button type="button" onClick={() => setShowHistoryDiagnostics(false)} style={{ float: "right" }}>閉じる</button>
          {historyDiagnostics ? Object.entries(historyDiagnostics).map(([name, ms]) => (
            <div key={name}>{name}: {ms} ms</div>
          )) : <div>計測中…</div>}
          <small>数値のみ表示。会話内容・認証情報は表示しません。</small>
        </aside>
      )}
    </main>
  );
}
