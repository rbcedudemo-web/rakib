"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import type { Participant, Room } from "livekit-client";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { dismissHand, endLive, joinLive, setMic } from "@/lib/live/actions";

interface Chat { id: string; name: string; text: string; teacher: boolean }

// Who is who is fixed by the server in the entry ticket: "t-…" teacher, "s-…" student.
const isTeacher = (p?: Participant) => !!p?.identity.startsWith("t-");
const handUp = (p?: Participant) => p?.attributes?.hand === "1";
const canSpeak = (p?: Participant) => !!p?.permissions?.canPublish;
type Source = "camera" | "microphone" | "screen_share";
const track = (p: Participant | undefined, source: Source) => {
  const pub = p?.getTrackPublication(source as never);
  return pub && !pub.isMuted ? pub.track?.mediaStreamTrack ?? null : null;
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

export function LiveRoom({ liveId, endedHref }: { liveId: string; endedHref: string }) {
  const { t } = useT();
  const roomRef = useRef<Room | null>(null);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [chat, setChat] = useState<Chat[]>([]);
  const [mark, setMark] = useState("");
  const [teacherMode, setTeacherMode] = useState(false);
  const [state, setState] = useState<"idle" | "joining" | "in" | "left">("idle");
  const [error, setError] = useState<MessageKey | null>(null);
  const [text, setText] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [chat.length]);
  useEffect(() => () => { roomRef.current?.disconnect().catch(() => {}); }, []);

  async function join() {
    setError(null);
    setState("joining");
    const r = await joinLive(liveId);
    if (!r.ok) { setError(r.error); setState("idle"); return; }
    try {
      const { Room, RoomEvent } = await import("livekit-client");
      const room = new Room({ adaptiveStream: true, dynacast: true });
      roomRef.current = room;
      for (const ev of [
        RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.TrackSubscribed,
        RoomEvent.TrackUnsubscribed, RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished,
        RoomEvent.LocalTrackUnpublished, RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantPermissionsChanged,
        RoomEvent.ParticipantNameChanged,
      ]) room.on(ev, refresh);
      room.on(RoomEvent.Disconnected, () => setState("left"));
      room.on(RoomEvent.DataReceived, (payload, from, _kind, topic) => {
        if (topic !== "chat" || !from) return;
        let msg = "";
        try { msg = String(JSON.parse(new TextDecoder().decode(payload)).text ?? ""); } catch { return; }
        if (!msg) return;
        setChat((c) => [...c, { id: `${from.identity}-${Date.now()}-${c.length}`, name: from.name || "?", text: msg.slice(0, 500), teacher: isTeacher(from) }]);
      });
      setMark(r.info.mark);
      setTeacherMode(r.info.role === "teacher");
      await room.connect(r.info.url, r.info.token);
      await room.startAudio().catch(() => {});
      setState("in");
      refresh();
    } catch (e) {
      console.error("live room join failed", e);
      roomRef.current?.disconnect().catch(() => {});
      roomRef.current = null;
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

  const room = roomRef.current;
  if (!room || state !== "in")
    return (
      <Card className="space-y-3">
        <p className="text-neutral-700">{t(teacherMode ? "live.room.teacherIntro" : "live.room.intro")}</p>
        <Button type="button" onClick={join} disabled={state === "joining"}>
          {state === "joining" ? t("live.room.joining") : t("live.room.enter")}
        </Button>
        {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
      </Card>
    );

  const me = room.localParticipant;
  const others = [...room.remoteParticipants.values()];
  const all: Participant[] = [me, ...others];
  const teacher = teacherMode ? me : others.find(isTeacher);
  const sharer = all.find((p) => track(p, "screen_share"));
  const screen = track(sharer, "screen_share");
  const cam = track(teacher, "camera");
  const students = others.filter((p) => !isTeacher(p));
  const speakers = students.filter(canSpeak);
  const hands = students.filter((p) => handUp(p) && !canSpeak(p));
  const audioOn = me.isMicrophoneEnabled;
  const videoOn = me.isCameraEnabled;
  const screenOn = me.isScreenShareEnabled;
  const iCanSpeak = !teacherMode && canSpeak(me);
  const myHand = handUp(me);
  const fail = (r: { ok: boolean; error?: MessageKey }) => { if (!r.ok && r.error) setError(r.error); else setError(null); };
  const act = (p: Promise<unknown>) => p.then(refresh).catch((e) => { console.error("live room action failed", e); setError("live.error.server"); });
  const setHand = (up: boolean) => act(me.setAttributes({ hand: up ? "1" : "" }));
  const give = (p: Participant) => setMic(liveId, p.identity, true).then(fail);
  const take = (p: Participant) => setMic(liveId, p.identity, false).then(fail);
  const lower = (p: Participant) => dismissHand(liveId, p.identity).then(fail);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      {others.map((p) => <Voice key={p.identity} track={track(p, "microphone")} />)}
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

        {speakers.length > 0 && <p className="text-sm text-neutral-700">🎤 {t("live.room.speaking")}: {speakers.map((s) => s.name).join(", ")}</p>}

        <div className="flex flex-wrap gap-2">
          {teacherMode ? (
            <>
              <Button type="button" variant={audioOn ? "secondary" : "danger"} onClick={() => act(me.setMicrophoneEnabled(!audioOn))}>
                {audioOn ? "🎤 " + t("live.room.micOff") : "🔇 " + t("live.room.micOn")}
              </Button>
              <Button type="button" variant={videoOn ? "secondary" : "danger"} onClick={() => act(me.setCameraEnabled(!videoOn))}>
                📷 {t(videoOn ? "live.room.camOff" : "live.room.camOn")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => act(me.setScreenShareEnabled(!screenOn))}>
                🖥 {t(screenOn ? "live.room.shareStop" : "live.room.share")}
              </Button>
              <Button type="button" variant="danger" onClick={() => endLive(liveId).then((r) => { fail(r); room.disconnect().catch(() => {}); })}>
                {t("live.room.end")}
              </Button>
            </>
          ) : iCanSpeak ? (
            <Button type="button" variant={audioOn ? "secondary" : "primary"} onClick={() => act(me.setMicrophoneEnabled(!audioOn))}>
              🎤 {t(audioOn ? "live.room.micOff" : "live.room.micOn")}
            </Button>
          ) : myHand ? (
            <Button type="button" variant="secondary" onClick={() => setHand(false)}>✋ {t("live.room.handDown")}</Button>
          ) : (
            <Button type="button" onClick={() => setHand(true)}>✋ {t("live.room.handUp")}</Button>
          )}
          <Button type="button" variant="ghost" onClick={() => room.disconnect().catch(() => {})}>{t("live.room.leave")}</Button>
        </div>
        {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}

        {teacherMode && (
          <Card className="space-y-2">
            <h2 className="font-bold text-neutral-900">✋ {t("live.room.hands")} <span className="text-sm font-normal text-neutral-500">· {t("live.room.students", { n: String(students.length) })}</span></h2>
            {hands.length === 0 && speakers.length === 0 && <p className="text-sm text-neutral-500">{t("live.room.noHands")}</p>}
            <ul className="space-y-2">
              {hands.map((p) => (
                <li key={p.identity} className="flex flex-wrap items-center justify-between gap-2">
                  <span>✋ {p.name}</span>
                  <span className="flex gap-2">
                    <Button type="button" onClick={() => give(p)}>🎤 {t("live.room.giveMic")}</Button>
                    <Button type="button" variant="ghost" onClick={() => lower(p)}>{t("live.room.dismiss")}</Button>
                  </span>
                </li>
              ))}
              {speakers.map((p) => (
                <li key={p.identity} className="flex flex-wrap items-center justify-between gap-2">
                  <span>🎤 {p.name}</span>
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
            if (!msg) return;
            const data = new TextEncoder().encode(JSON.stringify({ text: msg }));
            act(me.publishData(data, { reliable: true, topic: "chat" }));
            setChat((c) => [...c, { id: `me-${Date.now()}`, name: me.name || "", text: msg, teacher: teacherMode }]);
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
