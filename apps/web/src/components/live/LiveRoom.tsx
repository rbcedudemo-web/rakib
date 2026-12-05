"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { HMSActions, HMSMessage, HMSPeer, HMSStoreWrapper } from "@100mslive/hms-video-store";
import type { MessageKey } from "@rupshi/shared";
import { useT } from "@/lib/i18n-client";
import { Button, Card } from "@/components/ui";
import { joinLive } from "@/lib/live/actions";

type Sdk = typeof import("@100mslive/hms-video-store");
interface Room { actions: HMSActions; store: HMSStoreWrapper; sdk: Sdk }

/** Shows one video track. Picture-in-picture, right-click and download are switched off. */
function Video({ room, trackId, className }: { room: Room; trackId?: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !trackId) return;
    room.actions.attachVideo(trackId, el).catch(() => {});
    return () => { room.actions.detachVideo(trackId, el).catch(() => {}); };
  }, [room, trackId]);
  if (!trackId) return null;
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
      <span className={`absolute ${spots[pos]} rotate-[-12deg] whitespace-nowrap text-sm font-semibold text-white/40 transition-all duration-1000 sm:text-base`}>
        {text}
      </span>
      <span className={`absolute ${spots[(pos + 2) % 4]} rotate-[-12deg] whitespace-nowrap text-xs font-semibold text-white/25`}>
        {text}
      </span>
    </div>
  );
}

function useSelect<T>(room: Room | null, selector: (s: never) => T, fallback: T): T {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => {
    if (!room) return;
    return room.store.subscribe((x: T) => setV(x), selector as never);
  }, [room, selector]);
  return v;
}

export function LiveRoom({ liveId, endedHref }: { liveId: string; endedHref: string }) {
  const { t } = useT();
  const [room, setRoom] = useState<Room | null>(null);
  const [mark, setMark] = useState("");
  const [isTeacher, setIsTeacher] = useState(false);
  const [state, setState] = useState<"idle" | "joining" | "in" | "left">("idle");
  const [error, setError] = useState<MessageKey | null>(null);
  const [text, setText] = useState("");
  const chatEnd = useRef<HTMLDivElement>(null);

  const sdk = room?.sdk;
  const sel = useMemo(() => ({
    peers: sdk?.selectPeers ?? (() => []),
    connected: sdk?.selectIsConnectedToRoom ?? (() => false),
    messages: sdk?.selectHMSMessages ?? (() => []),
    local: sdk?.selectLocalPeer ?? (() => undefined),
    audioOn: sdk?.selectIsLocalAudioEnabled ?? (() => false),
    videoOn: sdk?.selectIsLocalVideoEnabled ?? (() => false),
    screenOn: sdk?.selectIsLocalScreenShared ?? (() => false),
    sharing: sdk?.selectPeerScreenSharing ?? (() => undefined),
  }), [sdk]);

  const peers = useSelect<HMSPeer[]>(room, sel.peers as never, []);
  const connected = useSelect<boolean>(room, sel.connected as never, false);
  const messages = useSelect<HMSMessage[]>(room, sel.messages as never, []);
  const me = useSelect<HMSPeer | undefined>(room, sel.local as never, undefined);
  const audioOn = useSelect<boolean>(room, sel.audioOn as never, false);
  const videoOn = useSelect<boolean>(room, sel.videoOn as never, false);
  const screenOn = useSelect<boolean>(room, sel.screenOn as never, false);
  const sharer = useSelect<HMSPeer | undefined>(room, sel.sharing as never, undefined);
  const screenTrack = sharer && room ? room.store.getState(room.sdk.selectScreenShareByPeerID(sharer.id))?.id : undefined;

  // When the room closes (teacher ended it, or we left), show the end card.
  const wasIn = useRef(false);
  useEffect(() => {
    if (connected) { wasIn.current = true; setState("in"); }
    else if (wasIn.current) setState("left");
  }, [connected]);

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: "nearest" }); }, [messages.length]);
  useEffect(() => () => { room?.actions.leave().catch(() => {}); }, [room]);

  async function join() {
    setError(null);
    setState("joining");
    const r = await joinLive(liveId);
    if (!r.ok) { setError(r.error); setState("idle"); return; }
    try {
      const mod = await import("@100mslive/hms-video-store");
      const manager = new mod.HMSReactiveStore();
      manager.triggerOnSubscribe();
      const next: Room = { actions: manager.getActions(), store: manager.getStore(), sdk: mod };
      setRoom(next);
      setMark(r.info.mark);
      setIsTeacher(r.info.role === "teacher");
      await next.actions.join({
        userName: r.info.name,
        authToken: r.info.token,
        settings: { isAudioMuted: r.info.role !== "teacher", isVideoMuted: r.info.role !== "teacher" },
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

  if (!room || state !== "in")
    return (
      <Card className="space-y-3">
        <p className="text-neutral-700">{t(isTeacher ? "live.room.teacherIntro" : "live.room.intro")}</p>
        <Button type="button" onClick={join} disabled={state === "joining"}>
          {state === "joining" ? t("live.room.joining") : t("live.room.enter")}
        </Button>
        {error && <p role="alert" className="text-sm font-semibold text-accent-700">{t(error)}</p>}
      </Card>
    );

  const teacher = peers.find((p) => p.roleName === "teacher" && !p.isLocal) ?? (isTeacher ? me : undefined);
  const speakers = peers.filter((p) => p.roleName === "speaker");
  const hands = peers.filter((p) => p.isHandRaised && p.roleName === "student");
  const iAmSpeaker = me?.roleName === "speaker";
  const studentsCount = peers.filter((p) => p.roleName !== "teacher").length;
  const a = room.actions;
  const run = (p: Promise<unknown>) => { p.catch((e) => console.error("live action failed", e)); };

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <div className="space-y-3">
        <div className="relative aspect-video w-full overflow-hidden rounded-card bg-neutral-900" onContextMenu={(e) => e.preventDefault()}>
          {screenTrack ? (
            <Video room={room} trackId={screenTrack} className="h-full w-full object-contain" />
          ) : teacher?.videoTrack ? (
            <Video room={room} trackId={teacher.videoTrack} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-white/70">{t(teacher ? "live.room.cameraOff" : "live.room.waitTeacher")}</div>
          )}
          {screenTrack && teacher?.videoTrack && (
            <div className="absolute bottom-2 right-2 w-1/4 overflow-hidden rounded-lg border border-white/30">
              <Video room={room} trackId={teacher.videoTrack} className="aspect-video w-full object-cover" />
            </div>
          )}
          <Watermark text={mark} />
          <span className="absolute left-2 top-2 rounded bg-accent-600 px-2 py-0.5 text-xs font-bold text-white">● {t("live.now")}</span>
        </div>

        {speakers.length > 0 && (
          <p className="text-sm text-neutral-700">🎤 {t("live.room.speaking")}: {speakers.map((s) => s.name).join(", ")}</p>
        )}

        <div className="flex flex-wrap gap-2">
          {isTeacher ? (
            <>
              <Button type="button" variant={audioOn ? "secondary" : "danger"} onClick={() => run(a.setLocalAudioEnabled(!audioOn))}>
                {audioOn ? "🎤 " + t("live.room.micOff") : "🔇 " + t("live.room.micOn")}
              </Button>
              <Button type="button" variant={videoOn ? "secondary" : "danger"} onClick={() => run(a.setLocalVideoEnabled(!videoOn))}>
                {videoOn ? "📷 " + t("live.room.camOff") : "📷 " + t("live.room.camOn")}
              </Button>
              <Button type="button" variant="secondary" onClick={() => run(a.setScreenShareEnabled(!screenOn))}>
                🖥 {t(screenOn ? "live.room.shareStop" : "live.room.share")}
              </Button>
              <Button type="button" variant="danger" onClick={() => run(a.endRoom(false, "class ended"))}>{t("live.room.end")}</Button>
            </>
          ) : (
            <>
              {iAmSpeaker ? (
                <Button type="button" variant={audioOn ? "secondary" : "primary"} onClick={() => run(a.setLocalAudioEnabled(!audioOn))}>
                  {audioOn ? "🎤 " + t("live.room.micOff") : "🎤 " + t("live.room.micOn")}
                </Button>
              ) : me?.isHandRaised ? (
                <Button type="button" variant="secondary" onClick={() => run(a.lowerLocalPeerHand())}>✋ {t("live.room.handDown")}</Button>
              ) : (
                <Button type="button" onClick={() => run(a.raiseLocalPeerHand())}>✋ {t("live.room.handUp")}</Button>
              )}
            </>
          )}
          <Button type="button" variant="ghost" onClick={() => run(a.leave())}>{t("live.room.leave")}</Button>
        </div>

        {isTeacher && (
          <Card className="space-y-2">
            <h2 className="font-bold text-neutral-900">✋ {t("live.room.hands")} <span className="text-sm font-normal text-neutral-500">· {t("live.room.students", { n: String(studentsCount) })}</span></h2>
            {hands.length === 0 && speakers.length === 0 && <p className="text-sm text-neutral-500">{t("live.room.noHands")}</p>}
            <ul className="space-y-2">
              {hands.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>✋ {p.name}</span>
                  <span className="flex gap-2">
                    <Button type="button" onClick={() => { run(a.changeRoleOfPeer(p.id, "speaker", true)); run(a.lowerRemotePeerHand(p.id)); }}>🎤 {t("live.room.giveMic")}</Button>
                    <Button type="button" variant="ghost" onClick={() => run(a.lowerRemotePeerHand(p.id))}>{t("live.room.dismiss")}</Button>
                  </span>
                </li>
              ))}
              {speakers.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>🎤 {p.name}</span>
                  <Button type="button" variant="secondary" onClick={() => run(a.changeRoleOfPeer(p.id, "student", true))}>{t("live.room.takeMic")}</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <Card className="flex max-h-[70vh] min-h-[320px] flex-col">
        <h2 className="mb-2 font-bold text-neutral-900">💬 {t("live.room.chat")}</h2>
        <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
          {messages.length === 0 && <p className="text-neutral-500">{t("live.room.chatEmpty")}</p>}
          {messages.map((m) => (
            <div key={m.id} className={m.senderRole === "teacher" ? "rounded-lg bg-primary-50 p-2" : "p-1"}>
              <span className="font-semibold text-neutral-900">{m.senderName ?? "…"}{m.senderRole === "teacher" && ` (${t("live.room.teacher")})`}: </span>
              <span className="whitespace-pre-wrap break-words text-neutral-800">{String(m.message)}</span>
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
            run(a.sendBroadcastMessage(msg));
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
