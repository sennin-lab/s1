import { AutomationPage } from "./AutomationPage";
import { BotsPage } from "./BotsPage";
import { CodePage } from "./CodePage";
import { HelpPage } from "./HelpPage";
import { LibraryPage } from "./LibraryPage";
import { PagesProps } from "../types";
import { PlansPage } from "./PlansPage";
import { ProjectsPage } from "./ProjectsPage";
import { SettingsPage } from "./SettingsPage";
import { UsagePage } from "./UsagePage";
import {
  createContext,
  Fragment,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
  type ReactNode,
  type TouchEvent,
  type WheelEvent as RWheelEvent,
} from "react";
import { createPortal } from "react-dom";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import * as I from "../icons";
import { Setup, Splash } from "../Setup";
import { GLASS_CSS, GlassLayer } from "../components/liquid-glass/glass-layer";
import { applyEdits, buildContext, exportZip, loadZip, parseEdits, type Edit, type Files } from "../lib/codebase";
import {
  DEFAULT_SYSTEM,
  MODES,
  VISION_MODEL,
  checkKey,
  makeTitle,
  routeOf,
  type Route,
  readAttachment,
  streamChat,
  toApiMessages,
} from "../lib/api";
import {
  loadData,
  loadSettings,
  saveData,
  saveSettings,
  type Att,
  type Automation,
  type Chat,
  type Data,
  type LibraryItem,
  type Msg,
  type Plan,
  type Project,
  type ReplyRef,
  type Settings,
  type Usage,
  thisMonth,
} from "../lib/store";

/* ==========================================================
   型・定数
   ========================================================== */

export function Pages(p: PagesProps) {
  switch (p.view) {
    case "automation":
      return <AutomationPage automations={p.data.automations} setAutomations={p.setAutomations} onRun={p.onRunAutomation} flash={p.flash} />;
    case "library":
      return <LibraryPage library={p.data.library} onDelete={p.onDeleteLibrary} flash={p.flash} />;
    case "projects":
      return (
        <ProjectsPage
          projects={p.data.projects}
          chats={p.data.chats}
          onCreate={p.onCreateProject}
          onDelete={p.onDeleteProject}
          onNewChat={(pid) => p.onNewChat(pid)}
          onOpenChat={p.onOpenChat}
          flash={p.flash}
        />
      );
    case "bots":
      return <BotsPage onStart={(id) => p.onNewChat(null, id)} />;
    case "plans":
      return <PlansPage plan={p.settings.plan} onPlan={p.onPlan} />;
    case "settings":
      return (
        <SettingsPage
          settings={p.settings}
          quota={p.quota}
          patch={p.patch}
          flash={p.flash}
          onClearHistory={p.onClearHistory}
          onRedoSetup={p.onRedoSetup}
        />
      );
    case "usage":
      return <UsagePage usage={p.data.usage} chatCount={p.data.chats.length} quota={p.quota} />;
    case "help":
      return <HelpPage />;
    case "code":
      return <CodePage route={routeOf(p.settings)} model={MODES[p.settings.mode].model} flash={p.flash} />;
  }
}

/* ==========================================================
   アプリ本体
   ========================================================== */

