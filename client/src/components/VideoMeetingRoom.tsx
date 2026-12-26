import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Disc,
  Hand,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Radio,
  ShieldAlert,
  Sparkles,
  UserX,
  Users,
  Video,
  VideoOff,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { Call } from '@/types';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { MeetingNotesModal } from '@/components/MeetingNotesModal';

interface RemotePeer {
  socketId: string;
  userId: string;
  userName: string;
  audioMuted: boolean;
  videoOff: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  stream?: MediaStream;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function VideoMeetingRoom({
  call,
  onLeave,
}: {
  call: Call;
  onLeave: () => void;
}) {
  const { user, socket } = useAuth();
  const isHost = call.hostId === user?.id;

  const [audioMuted, setAudioMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(call.callType === 'AUDIO');
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingNotice, setRecordingNotice] = useState<string | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionNotice, setTranscriptionNotice] = useState<string | null>(null);
  const [showAiNotes, setShowAiNotes] = useState(false);
  const [mediaWarning, setMediaWarning] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showParticipants, setShowParticipants] = useState(false);
  const [remotePeers, setRemotePeers] = useState<Record<string, RemotePeer>>({});

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);

  const cleanupMeeting = useCallback(() => {
    Object.values(peerConnectionsRef.current).forEach((pc) => pc.close());
    peerConnectionsRef.current = {};

    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;

    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    speechRecRef.current?.stop();
    speechRecRef.current = null;

    socket?.emit('call:leave-room');
    api.post(`/calls/${call.roomCode}/leave`).catch(() => undefined);
  }, [call.roomCode, socket]);

  const createPeerConnection = useCallback(
    (targetSocketId: string, peerMeta: Omit<RemotePeer, 'stream'>) => {
      const existing = peerConnectionsRef.current[targetSocketId];
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peerConnectionsRef.current[targetSocketId] = pc;

      const stream = localStreamRef.current;
      if (stream) {
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      }

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket?.emit('webrtc:ice-candidate', {
            targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        const [remoteStream] = event.streams;
        setRemotePeers((prev) => ({
          ...prev,
          [targetSocketId]: {
            ...(prev[targetSocketId] ?? peerMeta),
            stream: remoteStream,
          },
        }));
      };

      return pc;
    },
    [socket],
  );

  useEffect(() => {
    let active = true;

    async function startLocalMediaAndJoin() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.callType !== 'AUDIO',
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
        }
      } catch {
        // Fallback: try audio-only or listen-only mode so users without camera/mic can still join
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          if (!active) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = audioOnly;
          setVideoOff(true);
          setMediaWarning('Camera unavailable — joined with microphone only.');
        } catch {
          setAudioMuted(true);
          setVideoOff(true);
          setMediaWarning('No microphone/camera detected — joined in listen-only mode.');
        }
      }

      if (!active || !socket) return;

      await api.post(`/calls/${call.roomCode}/join`).catch(() => undefined);
      socket.emit('call:join-room', {
        roomCode: call.roomCode,
        audioMuted: call.callType === 'AUDIO' ? false : audioMuted,
        videoOff: call.callType === 'AUDIO',
      });
    }

    startLocalMediaAndJoin();

    return () => {
      active = false;
      cleanupMeeting();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [call.roomCode, call.callType, socket]);

  useEffect(() => {
    if (!socket) return;

    const onExistingPeers = async ({ peers }: { peers: RemotePeer[] }) => {
      for (const peer of peers) {
        setRemotePeers((prev) => ({ ...prev, [peer.socketId]: peer }));
        const pc = createPeerConnection(peer.socketId, peer);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:offer', {
          targetSocketId: peer.socketId,
          offer,
          roomCode: call.roomCode,
        });
      }
    };

    const onPeerJoined = ({ peer }: { peer: RemotePeer }) => {
      setRemotePeers((prev) => ({ ...prev, [peer.socketId]: peer }));
    };

    const onOffer = async (payload: {
      fromSocketId: string;
      fromUserId: string;
      fromUserName: string;
      offer: RTCSessionDescriptionInit;
    }) => {
      const peerMeta: Omit<RemotePeer, 'stream'> = {
        socketId: payload.fromSocketId,
        userId: payload.fromUserId,
        userName: payload.fromUserName,
        audioMuted: false,
        videoOff: false,
        screenSharing: false,
        handRaised: false,
      };
      setRemotePeers((prev) => ({
        ...prev,
        [payload.fromSocketId]: prev[payload.fromSocketId] ?? peerMeta,
      }));
      const pc = createPeerConnection(payload.fromSocketId, peerMeta);
      await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', {
        targetSocketId: payload.fromSocketId,
        answer,
      });
    };

    const onAnswer = async (payload: {
      fromSocketId: string;
      answer: RTCSessionDescriptionInit;
    }) => {
      const pc = peerConnectionsRef.current[payload.fromSocketId];
      if (pc) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
      }
    };

    const onIceCandidate = async (payload: {
      fromSocketId: string;
      candidate: RTCIceCandidateInit;
    }) => {
      const pc = peerConnectionsRef.current[payload.fromSocketId];
      if (pc && payload.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => undefined);
      }
    };

    const onPeerMediaUpdated = ({ peer }: { peer: RemotePeer }) => {
      setRemotePeers((prev) => ({
        ...prev,
        [peer.socketId]: { ...prev[peer.socketId], ...peer },
      }));
    };

    const onPeerLeft = ({ socketId }: { socketId: string }) => {
      peerConnectionsRef.current[socketId]?.close();
      delete peerConnectionsRef.current[socketId];
      setRemotePeers((prev) => {
        const next = { ...prev };
        delete next[socketId];
        return next;
      });
    };

    const onHostCommand = ({ action, byName }: { action: 'MUTE' | 'REMOVE'; byName: string }) => {
      if (action === 'MUTE') {
        localStreamRef.current?.getAudioTracks().forEach((t) => {
          t.enabled = false;
        });
        setAudioMuted(true);
        socket.emit('call:media-state', { roomCode: call.roomCode, audioMuted: true });
        setMediaWarning(`Host (${byName}) muted your microphone.`);
      } else if (action === 'REMOVE') {
        cleanupMeeting();
        onLeave();
      }
    };

    const onRecordingUpdated = ({
      isRecording: rec,
      byName,
    }: {
      isRecording: boolean;
      byName: string;
    }) => {
      setRecordingNotice(rec ? `Meeting recording active (started by ${byName})` : null);
    };

    const onTranscriptionUpdated = ({
      isTranscribing: tr,
      byName,
    }: {
      isTranscribing: boolean;
      byName: string;
    }) => {
      setTranscriptionNotice(tr ? `Live AI transcription active (started by ${byName})` : null);
    };

    const onCallEnded = () => {
      cleanupMeeting();
      onLeave();
    };

    socket.on('call:existing-peers', onExistingPeers);
    socket.on('call:peer-joined', onPeerJoined);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    socket.on('call:peer-media-updated', onPeerMediaUpdated);
    socket.on('call:peer-left', onPeerLeft);
    socket.on('call:host-command', onHostCommand);
    socket.on('call:recording-updated', onRecordingUpdated);
    socket.on('call:transcription-updated', onTranscriptionUpdated);
    socket.on('call:ended', onCallEnded);

    return () => {
      socket.off('call:existing-peers', onExistingPeers);
      socket.off('call:peer-joined', onPeerJoined);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      socket.off('call:peer-media-updated', onPeerMediaUpdated);
      socket.off('call:peer-left', onPeerLeft);
      socket.off('call:host-command', onHostCommand);
      socket.off('call:recording-updated', onRecordingUpdated);
      socket.off('call:transcription-updated', onTranscriptionUpdated);
      socket.off('call:ended', onCallEnded);
    };
  }, [socket, call.roomCode, createPeerConnection, cleanupMeeting, onLeave]);

  function toggleAudio() {
    const nextMuted = !audioMuted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setAudioMuted(nextMuted);
    socket?.emit('call:media-state', { roomCode: call.roomCode, audioMuted: nextMuted });
  }

  function toggleVideo() {
    const nextOff = !videoOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setVideoOff(nextOff);
    socket?.emit('call:media-state', { roomCode: call.roomCode, videoOff: nextOff });
  }

  async function toggleScreenShare() {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender && camTrack) sender.replaceTrack(camTrack);
      });
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setScreenSharing(false);
      socket?.emit('call:media-state', { roomCode: call.roomCode, screenSharing: false });
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      screenStreamRef.current = displayStream;

      Object.values(peerConnectionsRef.current).forEach((pc) => {
        const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          sender.replaceTrack(screenTrack);
        } else {
          pc.addTrack(screenTrack, displayStream);
        }
      });

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }

      screenTrack.onended = () => {
        setScreenSharing(false);
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = localStreamRef.current;
        }
        socket?.emit('call:media-state', { roomCode: call.roomCode, screenSharing: false });
      };

      setScreenSharing(true);
      socket?.emit('call:media-state', { roomCode: call.roomCode, screenSharing: true });
    } catch {
      setMediaWarning('Screen sharing was cancelled or is unsupported in this browser.');
    }
  }

  function toggleHandRaise() {
    const next = !handRaised;
    setHandRaised(next);
    socket?.emit('call:media-state', { roomCode: call.roomCode, handRaised: next });
  }

  function toggleRecording() {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      socket?.emit('call:recording-state', { roomCode: call.roomCode, isRecording: false });
      return;
    }

    const stream = screenStreamRef.current ?? localStreamRef.current;
    if (!stream) {
      setMediaWarning('Active audio/video stream required to record.');
      return;
    }

    try {
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) recordedChunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${call.roomCode}-recording.webm`;
        a.click();
        URL.revokeObjectURL(url);
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      socket?.emit('call:recording-state', { roomCode: call.roomCode, isRecording: true });
    } catch {
      setMediaWarning('Browser MediaRecorder is unavailable for the current stream.');
    }
  }

  function toggleTranscription() {
    if (isTranscribing) {
      speechRecRef.current?.stop();
      speechRecRef.current = null;
      setIsTranscribing(false);
      socket?.emit('call:transcription-state', { roomCode: call.roomCode, isTranscribing: false });
      return;
    }

    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setMediaWarning(
        'Browser speech recognition is unavailable here — use "AI Notes" to add transcript lines & summarize.',
      );
      setShowAiNotes(true);
      return;
    }

    const recognition = new SpeechRecCtor() as {
      continuous: boolean;
      interimResults: boolean;
      lang: string;
      onresult: ((ev: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
      onerror: (() => void) | null;
      start: () => void;
      stop: () => void;
    };

    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.lang = 'en-US';
    recognition.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        if (res.isFinal) {
          const spokenText = res[0]?.transcript?.trim();
          if (spokenText) {
            api
              .post(`/ai/calls/${call.id}/transcripts`, {
                speakerName: user?.name ?? 'Participant',
                text: spokenText,
                timestampMs: Date.now(),
              })
              .catch(() => undefined);
          }
        }
      }
    };
    recognition.onerror = () => {
      setIsTranscribing(false);
      socket?.emit('call:transcription-state', { roomCode: call.roomCode, isTranscribing: false });
    };

    recognition.start();
    speechRecRef.current = recognition;
    setIsTranscribing(true);
    socket?.emit('call:transcription-state', { roomCode: call.roomCode, isTranscribing: true });
  }

  function copyMeetingLink() {
    const url = `${window.location.origin}/?room=${call.roomCode}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  async function handleEndForAll() {
    await api.post(`/calls/${call.roomCode}/end`).catch(() => undefined);
    cleanupMeeting();
    onLeave();
  }

  const peerList = Object.values(remotePeers);
  const totalParticipants = 1 + peerList.length;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50 text-slate-900">
      {/* Meeting Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
            <Video className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">{call.title}</h2>
              <Badge variant="emerald">{call.roomCode}</Badge>
              <Badge variant="blue">{call.callType}</Badge>
            </div>
            <p className="text-xs text-slate-500">
              {totalParticipants} participant{totalParticipants === 1 ? '' : 's'} connected
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {recordingNotice && (
            <div className="flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-medium text-red-700">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              {recordingNotice}
            </div>
          )}
          {transcriptionNotice && (
            <div className="flex items-center gap-1.5 rounded-full border border-purple-200 bg-purple-50 px-3 py-1 text-xs font-medium text-purple-700">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              {transcriptionNotice}
            </div>
          )}
          <Button size="sm" variant="secondary" onClick={copyMeetingLink}>
            {copiedLink ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                Link Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </Button>
          <Button
            size="sm"
            variant={showParticipants ? 'primary' : 'outline'}
            onClick={() => setShowParticipants((v) => !v)}
          >
            <Users className="h-3.5 w-3.5" />
            Participants ({totalParticipants})
          </Button>
        </div>
      </header>

      {mediaWarning && (
        <div className="flex items-center justify-between border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          <span className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            {mediaWarning}
          </span>
          <button
            type="button"
            onClick={() => setMediaWarning(null)}
            className="underline hover:text-amber-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Stage + Participants Drawer */}
      <div className="flex flex-1 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-6">
          <div
            className={`mx-auto grid h-full max-w-6xl gap-4 ${
              totalParticipants === 1
                ? 'grid-cols-1 max-w-3xl'
                : totalParticipants === 2
                  ? 'grid-cols-1 md:grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            }`}
          >
            {/* Local Video Tile */}
            <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  videoOff && !screenSharing ? 'hidden' : ''
                }`}
              />
              {videoOff && !screenSharing && (
                <div className="flex flex-col items-center gap-2">
                  <Avatar name={user?.name ?? 'You'} size="lg" />
                  <p className="text-sm font-medium text-slate-300">{user?.name} (You)</p>
                </div>
              )}

              <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-slate-950/80 px-2.5 py-1 text-xs backdrop-blur-sm">
                <span className="font-medium text-white">
                  {user?.name} (You){isHost ? ' • Host' : ''}
                </span>
                {audioMuted && <MicOff className="h-3.5 w-3.5 text-red-400" />}
                {screenSharing && <Badge variant="blue">Presenting</Badge>}
                {handRaised && <Hand className="h-3.5 w-3.5 text-amber-400" />}
              </div>
            </div>

            {/* Remote Peer Tiles */}
            {peerList.map((peer) => (
              <RemoteVideoTile key={peer.socketId} peer={peer} />
            ))}
          </div>
        </div>

        {showParticipants && (
          <aside className="w-80 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              In Meeting ({totalParticipants})
            </h3>
            <div className="mt-3 space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="flex items-center gap-2.5">
                  <Avatar name={user?.name ?? 'You'} size="sm" />
                  <div>
                    <p className="text-xs font-semibold text-slate-900">{user?.name} (You)</p>
                    <p className="text-[10px] text-slate-500">{isHost ? 'Host' : 'Participant'}</p>
                  </div>
                </div>
                {audioMuted && <MicOff className="h-3.5 w-3.5 text-red-500" />}
              </div>

              {peerList.map((peer) => (
                <div
                  key={peer.socketId}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <Avatar name={peer.userName} size="sm" />
                    <div>
                      <p className="text-xs font-semibold text-slate-900">{peer.userName}</p>
                      <p className="text-[10px] text-slate-500">
                        {peer.handRaised ? 'Hand raised' : 'Connected'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {isHost && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            socket?.emit('call:host-action', {
                              roomCode: call.roomCode,
                              targetSocketId: peer.socketId,
                              action: 'MUTE',
                            })
                          }
                          title="Mute participant"
                          className="rounded p-1 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
                        >
                          <VolumeX className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            socket?.emit('call:host-action', {
                              roomCode: call.roomCode,
                              targetSocketId: peer.socketId,
                              action: 'REMOVE',
                            })
                          }
                          title="Remove participant"
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Controls Dock */}
      <footer className="flex flex-wrap items-center justify-center gap-3 border-t border-slate-200 bg-white px-6 py-4">
        <Button
          variant={audioMuted ? 'danger' : 'secondary'}
          onClick={toggleAudio}
          title={audioMuted ? 'Unmute Mic' : 'Mute Mic'}
        >
          {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          {audioMuted ? 'Unmute' : 'Mute'}
        </Button>

        <Button
          variant={videoOff ? 'danger' : 'secondary'}
          onClick={toggleVideo}
          title={videoOff ? 'Turn Camera On' : 'Turn Camera Off'}
        >
          {videoOff ? <VideoOff className="h-4 w-4" /> : <Video className="h-4 w-4" />}
          {videoOff ? 'Start Video' : 'Stop Video'}
        </Button>

        <Button
          variant={screenSharing ? 'primary' : 'secondary'}
          onClick={toggleScreenShare}
        >
          <MonitorUp className="h-4 w-4" />
          {screenSharing ? 'Stop Sharing' : 'Share Screen'}
        </Button>

        <Button
          variant={handRaised ? 'primary' : 'secondary'}
          onClick={toggleHandRaise}
        >
          <Hand className="h-4 w-4" />
          {handRaised ? 'Lower Hand' : 'Raise Hand'}
        </Button>

        <Button
          variant={isRecording ? 'danger' : 'secondary'}
          onClick={toggleRecording}
        >
          <Disc className={`h-4 w-4 ${isRecording ? 'animate-spin' : ''}`} />
          {isRecording ? 'Stop Recording' : 'Record'}
        </Button>

        <Button
          variant={isTranscribing ? 'primary' : 'secondary'}
          onClick={toggleTranscription}
        >
          <Sparkles className="h-4 w-4" />
          {isTranscribing ? 'Stop Transcript' : 'Live Transcript'}
        </Button>

        <Button variant="outline" onClick={() => setShowAiNotes(true)}>
          <Sparkles className="h-4 w-4 text-purple-600" />
          AI Notes
        </Button>

        <Button
          variant="danger"
          onClick={() => {
            cleanupMeeting();
            onLeave();
          }}
        >
          <PhoneOff className="h-4 w-4" />
          Leave
        </Button>

        {isHost && (
          <Button variant="outline" onClick={handleEndForAll}>
            End for All
          </Button>
        )}
      </footer>

      <MeetingNotesModal
        open={showAiNotes}
        call={call}
        onClose={() => setShowAiNotes(false)}
      />
    </div>
  );
}

function RemoteVideoTile({ peer }: { peer: RemotePeer }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
    }
  }, [peer.stream]);

  return (
    <div className="relative flex min-h-[260px] items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
      {peer.stream && !peer.videoOff ? (
        <video ref={videoRef} autoPlay playsInline className="h-full w-full object-cover" />
      ) : (
        <div className="flex flex-col items-center gap-2">
          <Avatar name={peer.userName} size="lg" />
          <p className="text-sm font-medium text-slate-300">{peer.userName}</p>
        </div>
      )}

      <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-lg bg-slate-950/80 px-2.5 py-1 text-xs backdrop-blur-sm">
        <span className="font-medium text-white">{peer.userName}</span>
        {peer.audioMuted && <MicOff className="h-3.5 w-3.5 text-red-400" />}
        {peer.screenSharing && <Badge variant="blue">Presenting</Badge>}
        {peer.handRaised && <Hand className="h-3.5 w-3.5 text-amber-400" />}
      </div>
    </div>
  );
}
