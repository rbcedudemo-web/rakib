import "server-only";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";

/**
 * LiveKit Cloud video rooms for live classes. Server only.
 * Needs LIVEKIT_URL (wss://<project>.livekit.cloud), LIVEKIT_API_KEY and LIVEKIT_API_SECRET
 * in the hosting settings (cloud.livekit.io, Settings > API keys).
 * A room is made by LiveKit itself when the first person enters.
 */
export function liveConfigured() {
  return !!(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
}

export function liveUrl() {
  return process.env.LIVEKIT_URL!;
}

/** One room per live class. */
export function roomNameFor(liveId: string) {
  return `live-${liveId.replace(/-/g, "")}`;
}

/**
 * Who someone is in the room is set only here, on the server, and cannot be changed
 * by the browser: "t-<user id>" for the teacher, "s-<user id>" for a student.
 */
export function identityFor(userId: string, teacher: boolean) {
  return `${teacher ? "t" : "s"}-${userId}`;
}

/** What a student may do. With the microphone given, they may also send their voice (nothing else). */
export function studentPermission(mic: boolean) {
  return {
    canSubscribe: true,
    canPublish: mic,
    canPublishSources: mic ? [TrackSource.MICROPHONE] : [],
    canPublishData: true, // chat
    canUpdateMetadata: true, // raise / lower the hand
  };
}

/**
 * Entry ticket for one person. The teacher may send camera, microphone and screen and
 * manage the room. A student may only watch, chat and raise a hand until the teacher
 * gives the microphone.
 */
export async function accessToken(o: { room: string; userId: string; userName: string; teacher: boolean; ttlSeconds: number }) {
  const at = new AccessToken(process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET, {
    identity: identityFor(o.userId, o.teacher),
    name: o.userName.slice(0, 60),
    ttl: Math.max(600, Math.min(o.ttlSeconds, 86400)),
  });
  at.addGrant(
    o.teacher
      ? { room: o.room, roomJoin: true, roomAdmin: true, canSubscribe: true, canPublish: true, canPublishData: true, canUpdateOwnMetadata: true }
      : {
          room: o.room,
          roomJoin: true,
          canSubscribe: true,
          canPublish: false,
          canPublishSources: [],
          canPublishData: true,
          canUpdateOwnMetadata: true,
        },
  );
  return at.toJwt();
}

function rooms() {
  const host = liveUrl().replace(/^wss:/, "https:").replace(/^ws:/, "http:");
  return new RoomServiceClient(host, process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
}

/** Give or take back a student's microphone. Giving it also puts the hand down. */
export async function setStudentMic(room: string, identity: string, on: boolean) {
  await rooms().updateParticipant(room, identity, { permission: studentPermission(on), attributes: { hand: "" } });
}

/** Put a student's raised hand down without giving the microphone. */
export async function lowerHand(room: string, identity: string) {
  await rooms().updateParticipant(room, identity, { attributes: { hand: "" } });
}

/** End the class: the room closes and everyone is put out. */
export async function closeRoom(room: string) {
  await rooms().deleteRoom(room);
}
