"use client";

import { useEffect, useRef, useState } from "react";
import { postJSON } from "@/components/ui";

type FBLoginResponse = { authResponse?: { code?: string } | null; status?: string };
declare global {
  interface Window {
    FB?: {
      init: (o: Record<string, unknown>) => void;
      login: (cb: (r: FBLoginResponse) => void, o: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

export interface WaSignup {
  appId: string;
  configId: string;
  graphVersion: string;
  esVersion: string;
}

/**
 * Connect WhatsApp: opens Meta's Embedded Signup window. The coach signs in with
 * Facebook, picks their business and types their number. Meta then checks they
 * own it: a code by text or call for a new number, or a QR scan in the WhatsApp
 * Business app for a number they already use there (it keeps working on the phone).
 */
export default function WhatsAppConnect({ signup, onDone, onError }: { signup: WaSignup; onDone: (msg: string) => void; onError: (msg: string) => void }) {
  const [ready, setReady] = useState(Boolean(typeof window !== "undefined" && window.FB));
  const [busy, setBusy] = useState(false);
  const session = useRef<{ wabaId?: string; phoneId?: string; businessApp?: boolean; cancelled?: string }>({});

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (typeof event.origin !== "string" || !/^https:\/\/([a-z0-9-]+\.)*facebook\.com$/.test(event.origin)) return;
      let data: { type?: string; event?: string; data?: { waba_id?: string; messaging_account_ids?: string[]; phone_number_id?: string; is_on_biz_app?: boolean; current_step?: string; error_message?: string; error_code?: string | number } };
      try {
        data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      const ev = String(data.event ?? "");
      if (ev.startsWith("FINISH")) {
        session.current = {
          wabaId: data.data?.waba_id ?? data.data?.messaging_account_ids?.[0],
          phoneId: data.data?.phone_number_id,
          businessApp: ev.includes("WHATSAPP_BUSINESS_APP") || data.data?.is_on_biz_app === true,
        };
      } else if (ev === "CANCEL" || ev === "ERROR") {
        session.current = { cancelled: explainSignupError(data.data?.error_code, data.data?.error_message) || (data.data?.current_step ? `Stopped at ${data.data.current_step.toLowerCase().replace(/_/g, " ")}.` : "Cancelled.") };
      }
    };
    window.addEventListener("message", onMessage);

    if (!window.FB) {
      window.fbAsyncInit = () => {
        window.FB!.init({ appId: signup.appId, autoLogAppEvents: true, xfbml: false, version: signup.graphVersion });
        setReady(true);
      };
      if (!document.getElementById("facebook-jssdk")) {
        const s = document.createElement("script");
        s.id = "facebook-jssdk";
        s.src = "https://connect.facebook.net/en_US/sdk.js";
        s.async = true;
        s.defer = true;
        s.crossOrigin = "anonymous";
        s.onerror = () => onError("Couldn't load Meta's sign-in. Check your connection or turn off a blocker for this page, then try again.");
        document.body.appendChild(s);
      }
    }
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = async (code: string) => {
    // Meta's window posts the account and number just before it closes; give it a moment.
    await new Promise((r) => setTimeout(r, 400));
    const res = await postJSON<{ number?: string; businessApp?: boolean; warnings?: string[] }>("/api/whatsapp/connect", { code, ...session.current });
    setBusy(false);
    if (res.error) return onError(res.error);
    const where = res.businessApp ? " Keep using the WhatsApp Business app on your phone too." : "";
    onDone(`WhatsApp connected${res.number ? `: ${res.number}` : ""}.${where}${res.warnings?.length ? ` ${res.warnings.join(" ")}` : ""}`);
  };

  const launch = () => {
    if (!window.FB) return onError("Meta's sign-in is still loading. Try again in a second.");
    session.current = {};
    setBusy(true);
    window.FB.login(
      (response) => {
        const code = response.authResponse?.code;
        if (code) void finish(code);
        else {
          setBusy(false);
          if (session.current.cancelled) onError(`WhatsApp didn't connect. ${session.current.cancelled}`);
        }
      },
      {
        config_id: signup.configId,
        response_type: "code",
        override_default_response_type: true,
        // featureType adds "use the number on my WhatsApp Business app" (it keeps working on the phone).
        extras:
          signup.esVersion === "v5"
            ? { version: "v5" } // v5 offers the WhatsApp Business app path by default
            : { version: signup.esVersion, setup: {}, featureType: "whatsapp_business_app_onboarding", sessionInfoVersion: "3" },
      },
    );
  };

  return (
    <button type="button" className="btn btn-pill sm btn-primary" onClick={launch} disabled={!ready || busy}>
      {busy ? "Connecting…" : ready ? "Connect WhatsApp" : "Loading…"}
    </button>
  );
}

/** Meta's Embedded Signup error codes, in words a coach can act on. */
function explainSignupError(code: string | number | undefined, message: string | undefined): string | undefined {
  const c = String(code ?? "");
  if (c === "3441067") return "This number is already set up under a Meta business you don't manage. Sign in with the Facebook account that manages it, or ask whoever set it up to remove it.";
  if (c === "3441073") return "This number is connected to the Meta Business Suite inbox. Disconnect it there first, then try again.";
  if (c === "3441047") return "This WhatsApp account uses WhatsApp's paid marketing messages, so Meta won't connect it to another app.";
  if (c === "3441045" || c === "3441077") return "Meta wants more activity on this WhatsApp Business app number before it can connect. Keep using it and try again in a few days.";
  if (c === "2655123" || c === "2655082") return "This number is linked to a Facebook Page in a way that blocks connecting. Check the Page's WhatsApp settings.";
  return message;
}
