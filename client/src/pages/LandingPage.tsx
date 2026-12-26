import {
  ArrowRight,
  Bell,
  FileText,
  FolderKanban,
  Lock,
  MessageSquare,
  Mic,
  MonitorUp,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';

interface LandingPageProps {
  onLogin: () => void;
  onGetStarted: () => void;
}

export function LandingPage({ onLogin, onGetStarted }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-100 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <a href="#home" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white shadow-sm">
              <Video className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">ConnectSphere</span>
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a href="#home" className="text-slate-900 hover:text-teal-600 transition-colors">
              Home
            </a>
            <a href="#features" className="hover:text-teal-600 transition-colors">
              Features
            </a>
            <a href="#architecture" className="hover:text-teal-600 transition-colors">
              Tech Stack
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onLogin}
              className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Log in
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-teal-700 transition-colors"
            >
              Get started
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="home"
        className="relative overflow-hidden bg-gradient-to-br from-white via-teal-50/30 to-emerald-50/50 py-16 lg:py-24"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-6 lg:grid-cols-12">
          {/* Left Hero Copy */}
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3.5 py-1.5 text-xs font-semibold text-teal-700">
              <Sparkles className="h-3.5 w-3.5" />
              AI-powered meeting assistant & WebRTC
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.12] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.4rem]">
              Unified messaging,
              <span className="block text-teal-600">seamless meetings.</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Bring real-time chat, HD video conferencing, screen sharing, workspace channels, and
              AI-generated meeting summaries together in one fast, secure platform.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onGetStarted}
                className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-teal-600/20 hover:bg-teal-700 transition-all"
              >
                Launch Workspace
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onLogin}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 transition-all"
              >
                Demo Sign In
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-3 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-teal-600" />
                Role-based security
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Video className="h-4 w-4 text-teal-600" />
                HD WebRTC & screen share
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-teal-600" />
                Instant AI notes
              </span>
            </div>
          </div>

          {/* Right Hero Visual Showcase Card */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200/80 bg-white p-4 shadow-2xl shadow-teal-900/10">
              {/* Mock Window Header */}
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  <span className="ml-2 text-xs font-semibold text-slate-700">
                    Sprint Review • Room MEET-2026
                  </span>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  ● Live HD
                </span>
              </div>

              {/* Mock Video Grid + AI Notes Preview */}
              <div className="mt-3 grid grid-cols-2 gap-3">
                <div className="relative flex h-36 flex-col justify-between rounded-2xl bg-gradient-to-br from-slate-800 to-slate-900 p-3 text-white">
                  <div className="flex justify-end">
                    <span className="rounded-md bg-white/10 px-2 py-0.5 text-[10px]">Host</span>
                  </div>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-500 text-sm font-bold">
                    AS
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span>Aarav Sharma</span>
                    <Mic className="h-3.5 w-3.5 text-emerald-400" />
                  </div>
                </div>

                <div className="relative flex h-36 flex-col justify-between rounded-2xl bg-gradient-to-br from-indigo-900 to-slate-900 p-3 text-white">
                  <div className="flex justify-end">
                    <span className="rounded-md bg-blue-500/30 px-2 py-0.5 text-[10px] text-blue-200">
                      Presenting
                    </span>
                  </div>
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-500 text-sm font-bold">
                    PV
                  </div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span>Priya Verma</span>
                    <MonitorUp className="h-3.5 w-3.5 text-blue-300" />
                  </div>
                </div>
              </div>

              {/* Live Chat + AI Summary Strip */}
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    #general Chat
                  </p>
                  <p className="mt-1.5 text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">Rohan:</span> Uploaded the API
                    architecture deck!
                  </p>
                  <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-600 border border-slate-200">
                    👍 3 • Read by team
                  </div>
                </div>

                <div className="rounded-2xl border border-teal-100 bg-teal-50/70 p-3">
                  <p className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                    <Sparkles className="h-3 w-3" />
                    AI Action Item
                  </p>
                  <p className="mt-1.5 text-xs text-slate-700">
                    Priya will deploy the updated frontend build and share test notes.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8 Synopsis Modules Section */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-20">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-bold uppercase tracking-widest text-teal-600">
            Complete Platform
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Everything your team needs in one workspace
          </h2>
          <p className="mt-3 text-sm text-slate-600">
            Designed around all 8 core modules of the ConnectSphere B.Tech Major Project architecture.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <ModuleFeature
            icon={<Lock className="h-5 w-5 text-teal-600" />}
            title="Auth & RBAC Security"
            desc="JWT sessions, bcrypt hashing, profile controls, and role-based permissions."
          />
          <ModuleFeature
            icon={<MessageSquare className="h-5 w-5 text-blue-600" />}
            title="Real-Time Messaging"
            desc="1-on-1 DMs, group chats, typing indicators, read receipts, replies & reactions."
          />
          <ModuleFeature
            icon={<Video className="h-5 w-5 text-emerald-600" />}
            title="WebRTC Video Meetings"
            desc="HD audio/video calls, screen sharing, host controls, and shareable links."
          />
          <ModuleFeature
            icon={<FolderKanban className="h-5 w-5 text-indigo-600" />}
            title="Team Workspaces"
            desc="Public, private, and announcement channels with invite codes."
          />
          <ModuleFeature
            icon={<FileText className="h-5 w-5 text-amber-600" />}
            title="Secure File Sharing"
            desc="MIME & size-validated uploads with inline previews and access checks."
          />
          <ModuleFeature
            icon={<Bell className="h-5 w-5 text-rose-600" />}
            title="Smart Notifications"
            desc="Instant alerts for @mentions, DMs, incoming calls, and workspace updates."
          />
          <ModuleFeature
            icon={<Sparkles className="h-5 w-5 text-purple-600" />}
            title="AI Meeting Assistant"
            desc="Live speech-to-text transcripts, summaries, and extracted action items."
          />
          <ModuleFeature
            icon={<Users className="h-5 w-5 text-cyan-600" />}
            title="Admin & Analytics"
            desc="Platform usage stats, health monitoring, user roles, and CSV/JSON exports."
          />
        </div>
      </section>

      {/* Architecture Footer Banner */}
      <section id="architecture" className="border-t border-slate-100 bg-slate-50 py-14">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-6 text-center md:flex-row md:text-left">
          <div>
            <h3 className="text-xl font-bold text-slate-900">
              Ready to explore ConnectSphere?
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Built with React, TypeScript, Tailwind CSS, Node.js, Express, Prisma, Socket.IO &
              WebRTC.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={onLogin}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 hover:bg-slate-100"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={onGetStarted}
              className="rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Create Free Account
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

function ModuleFeature({
  icon,
  title,
  desc,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="inline-flex rounded-xl bg-slate-50 p-2.5 border border-slate-100">{icon}</div>
      <h3 className="mt-3.5 text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{desc}</p>
    </div>
  );
}
