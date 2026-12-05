"use client";

import { useEffect, useRef, useState } from "react";
import type { DailyCall, DailyParticipant } from "@daily-co/daily-js";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { joinLive } from "@/lib/live/actions";

interface Chat { id: string; name: string; text: string; teacher: boolean }
type AppMsg = { type: "chat"; text: string; name: string; teacher: boolean } | { type: "end" } | { type: "lower" };

const isTeacher = (p?: DailyParticipant) => !!p?.owner;
const handUp = (p?: DailyParticipant) => !!(p?.userData as { hand?: boolean } | undefined)?.hand;
const canSpeak = (p?: DailyParticipant) => {
  const c = p?.permissions?.canSend;
  return c === true || (c instanceof Set && c.has("audio"));
};

/** Plays one camera/screen track. Picture-in-picture, right-click and download are switched off. */
function Video({ track, className }: { track?: MediaStreamTrack | null; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = track ? new MediaStream([track]) : null;
  }, [track]);
  if (!track) return null;
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      disablePictureInPicture
      controlsList="nodownload nofullscreen noremoteplayback"
      onContextMenu={(e) => e.preventDefault()}
      className={className}
    />
  );
}

/** Plays a remote voice (teacher, or a student who has the microphone). */
function Voice({ track }: { track?: MediaStreamTrack | null }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = track ? new MediaStream([track]) : null;
    if (track) ref.current.play().catch(() => {});
  }, [track]);
  return <audio ref={ref} autoPlay />;
}

/** The viewer's ID drifts over the video so a screen recording shows who made it. */
function Watermark({ text }: { text: string }) {
  const [pos, setPos] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setPos((p) => (p + 1) % 4), 12_000);
    return () => clearInterval(id);
  }, []);
  if (!text) return null;
  const spots = ["left-[6%] top-[8%]", "right-[6%] top-[40%]", "left-[20%] bottom-[12%]", "right-[18%] top-[14%]"];
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden">
      <span className={`absolute ${spots[pos]} rotate-[-12deg] whitespace-nowrap text-sm font-semibold text-white/40 transition-all duration-1000 sm:text-base`}>{text}</span>
      <span className={`absolute ${spots[(pos + 2) % 4]} rotate-[-12deg] whitespace-nowrap text-xs font-semibold text-white/25`}>{text}</span>
    </div>
  );
}

const track = (p: DailyParticipant | undefined, kind: "video" | "audio" | "screenVideo") => {
  const t = p?.tracks?.[kind];
  return t && (t.state === "playable" || t.state === "sendable") ? t.persistentTrack ?? null : null;
};

export function LiveRoom({ liveId, endedHref }: { liveId: string; endedHref: string }) {
  const { t } = useT();
  const callRef = useRef<DailyCall | null>(null);
  const [people, setPeople] = useState<Record<string, DailyParticipant>>({});
  const [chat, setChat] = useState<Chat[]>([]);
  const [mark, setMark] = useState("");
  const [teacherMode, setTeacherMode] = useState(false);
  const [state, setState] = useState<"idle" | "joining" | "in" | "left">("idle");
  const [error, setError] = useState<MessageKey | null>(null);
  const [text, setText] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [chat.length]);
  useEffect(() => () => { callRef.current?.destroy().catch(() => {}); }, []);
  // A student who gets the microphone puts the hand down.
  const localP = people.local;
  useEffect(() => {
    if (!teacherMode && handUp(localP) && canSpeak(localP)) callRef.current?.setUserData({ hand: false }).catch(() => {});
  }, [localP, teacherMode]);

  async function join() {
    setError(null);
    setState("joining");
    const r = await joinLive(liveId);
    if (!r.ok) { setError(r.error); setState("idle"); return; }
    try {
      const Daily = (await import("@daily-co/daily-js")).default;
      const call = callRef.current ?? Daily.createCallObject({ subscribeToTracksAutomatically: true });
      callRef.current = call;
      const refresh = () => setPeople({ ...call.participants() });
      call
        .on("joined-meeting", () => { refresh(); setState("in"); })
        .on("participant-joined", refresh)
        .on("participant-updated", refresh)
        .on("participant-left", refresh)
        .on("track-started", refresh)
        .on("track-stopped", refresh)
        .on("left-meeting", () => setState("left"))
        .on("app-message", (e) => {
          const m = e?.data as AppMsg | undefined;
          if (!m) return;
          if (m.type === "end") { call.leave().catch(() => {}); return; }
          if (m.type === "lower") { call.setUserData({ hand: false }).catch(() => {}); return; }
          if (m.type === "chat") setChat((c) => [...c, { id: `${e!.fromId}-${Date.now()}-${c.length}`, name: m.name, text: String(m.text).slice(0, 500), teacher: !!m.teacher }]);
        })
        .on("error", (e) => { console.error("live room error", e); setError("live.error.server"); });
      setMark(r.info.mark);
      setTeacherMode(r.info.role === "teacher");
      await call.join({
        url: r.info.url,
        token: r.info.token,
        startVideoOff: r.info.role !== "teacher",
        startAudioOff: r.info.role !== "teacher",
      });
    } catch (e) {
      console.error("live room join failed", e);
      setError("live.error.server");
      setState("idle");
    }
  }

  if (state === "left")
    return (
      <Card className="space-y-3 text-center">
        <p className="text-lg font-semibold">{t("live.room.ended")}</p>
        <a href={endedHref} className="font-semibold text-primary-700 hover:underline">← {t("live.back")}</a>
      </Card>
    );

  const call = callRef.current;
  if (!call || state !== "in")
    return (
      <Card className="space-y-3">
        <p className="text-neutral-700">{t(teacherMode ? "live.room.teacherIntro" : "live.room.intro")}</p>
        <Button type="button" onClick={join} disabled={state === "joining"}>
          {state === "joining" ? t("live.room.joining") : t("live.room.enter")}
        </Button>
        {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
      </Card>
    );

  const all = Object.values(people);
  const me = people.local;
  const teacher = all.find((p) => isTeacher(p) && !p.local) ?? (teacherMode ? me : undefined);
  const sharer = all.find((p) => track(p, "screenVideo"));
  const screen = track(sharer, "screenVideo");
  const cam = track(teacher, "video");
  const students = all.filter((p) => !isTeacher(p));
  const speakers = students.filter((p) => canSpeak(p));
  const hands = students.filter((p) => handUp(p) && !canSpeak(p));
  const audioOn = !!me && call.localAudio();
  const videoOn = !!me && call.localVideo();
  const screenOn = !!me && call.localScreenVideo();
  const iCanSpeak = !teacherMode && canSpeak(me);
  const myHand = handUp(me);
  const setHand = (up: boolean) => call.setUserData({ hand: up }).catch(() => {});
  const give = (p: DailyParticipant) => call.updateParticipant(p.session_id, { updatePermissions: { canSend: new Set(["audio"] as const) } });
  const take = (p: DailyParticipant) => call.updateParticipant(p.session_id, { setAudio: false, updatePermissions: { canSend: false } });
  const lower = (p: DailyParticipant) => call.sendAppMessage({ type: "lower" }, p.session_id);


  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      {all.filter((p) => !p.local).map((p) => <Voice key={p.session_id} track={track(p, "audio")} />)}
      <div className="space-y-3">
        <div className="relative aspect-video w-full overflow-hidden rounded-card bg-neutral-900" onContextMenu={(e) => e.preventDefault()}>
          {screen ? (
            <Video track={screen} className="h-full w-full object-contain" />
          ) : cam ? (
            <Video track={cam} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-white/70">{t(teacher ? "live.room.cameraOff" : "live.room.waitTeacher")}</div>
          )}
          {screen && cam && (
            <div className="absolute bottom-2 right-2 w-1/4 overflow-hidden rounded-lg border border-white/30">
              <Video track={cam} className="aspect-video w-full object-cover" />
            </div>
          )}
          <Watermark text={mark} />
          <span className="absolute left-2 top-2 rounded bg-accent-600 px-2 py-0.5 text-xs font-bold text-white">● {t("live.now")}</span>
        </div>

        {speakers.length > 0 && <p className="text-sm text-neutral-700">🎤 {t("live.room.speaking")}: {speakers.map((s) => s.user_name).join(", ")}</p>}

        <div className="flex flex-wrap gap-2">
          {teacherMode ? (
            <>
              <Button type="button" variant={audioOn ? "secondary" : "danger"} onClick={() => call.setLocalAudio(!audioOn)}>
                {audioOn ? "🎤 " + t("live.room.micOff") : "🔇 " + t("live.room.micOn")}
              </Button>
              <Button type="button" variant={videoOn ? "secondary" : "danger"} onClick={() => call.setLocalVideo(!videoOn)}>
                📷 {t(videoOn ? "live.room.camOff" : "live.room.camOn")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => (screenOn ? call.stopScreenShare() : call.startScreenShare())}>
                🖥 {t(screenOn ? "live.room.shareStop" : "live.room.share")}
              </Button>
              <Button type="button" variant="danger" onClick={() => {
                call.sendAppMessage({ type: "end" }, "*");
                const out: Record<string, { eject: true }> = {};
                for (const p of students) out[p.session_id] = { eject: true };
                if (Object.keys(out).length) call.updateParticipants(out);
                call.leave().catch(() => {});
              }}>{t("live.room.end")}</Button>
            </>
          ) : iCanSpeak ? (
            <Button type="button" variant={audioOn ? "secondary" : "primary"} onClick={() => call.setLocalAudio(!audioOn)}>
              🎤 {t(audioOn ? "live.room.micOff" : "live.room.micOn")}
            </Button>
          ) : myHand ? (
            <Button type="button" variant="secondary" onClick={() => setHand(false)}>✋ {t("live.room.handDown")}</Button>
          ) : (
            <Button type="button" onClick={() => setHand(true)}>✋ {t("live.room.handUp")}</Button>
          )}
          <Button type="button" variant="ghost" onClick={() => call.leave().catch(() => {})}>{t("live.room.leave")}</Button>
        </div>

        {teacherMode && (
          <Card className="space-y-2">
            <h2 className="font-bold text-neutral-900">✋ {t("live.room.hands")} <span className="text-sm font-normal text-neutral-500">· {t("live.room.students", { n: String(students.length) })}</span></h2>
            {hands.length === 0 && speakers.length === 0 && <p className="text-sm text-neutral-500">{t("live.room.noHands")}</p>}
            <ul className="space-y-2">
              {hands.map((p) => (
                <li key={p.session_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>✋ {p.user_name}</span>
                  <span className="flex gap-2">
                    <Button type="button" onClick={() => give(p)}>🎤 {t("live.room.giveMic")}</Button>
                    <Button type="button" variant="ghost" onClick={() => lower(p)}>{t("live.room.dismiss")}</Button>
                  </span>
                </li>
              ))}
              {speakers.map((p) => (
                <li key={p.session_id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>🎤 {p.user_name}</span>
                  <Button type="button" variant="secondary" onClick={() => take(p)}>{t("live.room.takeMic")}</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <Card className="flex max-h-[70vh] min-h-[320px] flex-col">
        <h2 className="mb-2 font-bold text-neutral-900">💬 {t("live.room.chat")}</h2>
        <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
          {chat.length === 0 && <p className="text-neutral-500">{t("live.room.chatEmpty")}</p>}
          {chat.map((m) => (
            <div key={m.id} className={m.teacher ? "rounded-lg bg-primary-50 p-2" : "p-1"}>
              <span className="font-semibold text-neutral-900">{m.name}{m.teacher && ` (${t("live.room.teacher")})`}: </span>
              <span className="whitespace-pre-wrap break-words text-neutral-800">{m.text}</span>
            </div>
          ))}
          <div ref={chatEnd} />
        </div>
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const msg = text.trim().slice(0, 500);
            if (!msg || !me) return;
            const m: AppMsg = { type: "chat", text: msg, name: me.user_name, teacher: teacherMode };
            call.sendAppMessage(m, "*");
            setChat((c) => [...c, { id: `me-${Date.now()}`, name: me.user_name, text: msg, teacher: teacherMode }]);
            setText("");
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={500}
            placeholder={t("live.room.chatPlaceholder")}
            className="h-11 min-w-0 flex-1 rounded-[10px] border border-neutral-300 bg-white px-3 text-sm focus:border-primary-500"
          />
          <Button type="submit">{t("live.room.send")}</Button>
        </form>
      </Card>
    </div>
  );
}
