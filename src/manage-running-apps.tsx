import {
  Action,
  ActionPanel,
  Alert,
  Application,
  Icon,
  Keyboard,
  List,
  Toast,
  confirmAlert,
  getApplications,
  getPreferenceValues,
  showToast,
} from "@raycast/api";
import { runAppleScript, useCachedPromise } from "@raycast/utils";
import { useMemo, useState } from "react";

interface RunningApp {
  name: string;
  bundleId: string;
  path: string;
}

interface Preferences {
  confirmQuit: boolean;
}

// Never offered for quitting: quitting these breaks the desktop or Raycast itself.
const PROTECTED = new Set([
  "com.apple.finder",
  "com.apple.dock",
  "com.apple.systemuiserver",
  "com.apple.WindowManager",
  "com.apple.controlcenter",
  "com.raycast.macos",
]);

const LIST_SCRIPT = `
tell application "System Events"
  set ids to bundle identifier of every process whose background only is false
end tell
set AppleScript's text item delimiters to linefeed
return ids as text
`;

async function fetchRunningApps(): Promise<RunningApp[]> {
  try {
    const [installed, output] = await Promise.all([getApplications(), runAppleScript(LIST_SCRIPT)]);
    const byId = new Map<string, Application>();
    for (const app of installed) if (app.bundleId) byId.set(app.bundleId, app);

    const seen = new Set<string>();
    const apps: RunningApp[] = [];
    for (const raw of output.split("\n")) {
      const bundleId = raw.trim();
      if (!bundleId || seen.has(bundleId) || PROTECTED.has(bundleId)) continue;
      const app = byId.get(bundleId);
      if (!app) continue;
      seen.add(bundleId);
      apps.push({ name: app.name, bundleId, path: app.path });
    }
    return apps.sort((a, b) => a.name.localeCompare(b.name));
  } catch {
    throw new Error(
      "Could not list running apps. Allow Raycast under System Settings → Privacy & Security → Automation and Accessibility.",
    );
  }
}

// A bundle id is interpolated into AppleScript, so refuse anything that is not one.
function safeId(bundleId: string): string {
  if (!/^[A-Za-z0-9.\-_]+$/.test(bundleId)) throw new Error(`Unexpected bundle identifier: ${bundleId}`);
  return bundleId;
}

// A normal quit: apps with unsaved work still ask before closing.
async function quitApp(app: RunningApp): Promise<void> {
  await runAppleScript(`tell application id "${safeId(app.bundleId)}" to quit`);
}

async function hideApp(app: RunningApp): Promise<void> {
  await runAppleScript(
    `tell application "System Events" to set visible of (first process whose bundle identifier is "${safeId(app.bundleId)}") to false`,
  );
}

async function forceQuitApp(app: RunningApp): Promise<void> {
  await runAppleScript(
    `tell application "System Events" to set pid to unix id of (first process whose bundle identifier is "${safeId(app.bundleId)}")
do shell script "kill -9 " & pid`,
  );
}

const plural = (n: number) => `${n} app${n === 1 ? "" : "s"}`;

export default function Command() {
  const { confirmQuit } = getPreferenceValues<Preferences>();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const {
    data: apps = [],
    error,
    isLoading,
    revalidate,
  } = useCachedPromise(fetchRunningApps, [], { keepPreviousData: true });

  const byId = useMemo(() => new Map(apps.map((a) => [a.bundleId, a])), [apps]);
  const selectedApps = useMemo(
    () => [...selected].map((id) => byId.get(id)).filter((a): a is RunningApp => !!a),
    [selected, byId],
  );

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function quitMany(targets: RunningApp[], verb: string, action: (app: RunningApp) => Promise<void>) {
    if (targets.length === 0) return;
    if (confirmQuit && (targets.length > 1 || verb === "Force quit")) {
      const names = targets.map((a) => a.name).join(", ");
      const ok = await confirmAlert({
        title: `${verb} ${plural(targets.length)}?`,
        message: verb === "Force quit" ? `Unsaved changes will be lost: ${names}` : names,
        primaryAction: { title: verb, style: Alert.ActionStyle.Destructive },
      });
      if (!ok) return;
    }

    const toast = await showToast({ style: Toast.Style.Animated, title: `${verb} ${plural(targets.length)}…` });
    const failed: string[] = [];
    await Promise.all(
      targets.map((app) =>
        action(app).catch(() => {
          failed.push(app.name);
        }),
      ),
    );

    setSelected(new Set());
    // Apps take a moment to exit; give them one before reading the list again.
    await new Promise((r) => setTimeout(r, 400));
    await revalidate();

    if (failed.length === 0) {
      toast.style = Toast.Style.Success;
      toast.title = `${verb === "Quit" ? "Quit" : verb} ${plural(targets.length)}`;
    } else {
      toast.style = Toast.Style.Failure;
      toast.title = `${failed.length} of ${targets.length} failed`;
      toast.message = failed.join(", ");
    }
  }

  const retry = (
    <ActionPanel>
      <Action title="Retry" icon={Icon.ArrowClockwise} onAction={revalidate} />
    </ActionPanel>
  );

  if (error) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't load running apps"
          description={error.message}
          actions={retry}
        />
      </List>
    );
  }

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter running apps…">
      <List.EmptyView
        icon={Icon.AppWindowGrid3x3}
        title="Nothing to quit"
        description="No other apps are open."
        actions={retry}
      />
      {apps.map((app) => {
        const isSelected = selected.has(app.bundleId);
        // Return quits the highlighted app, or the whole selection when one exists.
        const targets = selected.size > 0 ? selectedApps : [app];
        return (
          <List.Item
            key={app.bundleId}
            icon={{ fileIcon: app.path }}
            title={app.name}
            keywords={[app.bundleId]}
            accessories={isSelected ? [{ icon: Icon.CheckCircle, tooltip: "Selected" }] : []}
            actions={
              <ActionPanel>
                <Action
                  title={selected.size > 0 ? `Quit ${plural(targets.length)}` : "Quit"}
                  icon={Icon.XMarkCircle}
                  onAction={() => quitMany(targets, "Quit", quitApp)}
                />
                <Action
                  title={isSelected ? "Deselect" : "Select"}
                  icon={isSelected ? Icon.Circle : Icon.CheckCircle}
                  shortcut={{ modifiers: [], key: "space" }}
                  onAction={() => toggle(app.bundleId)}
                />
                <ActionPanel.Section title="Bulk">
                  <Action
                    title="Quit All Except Selected"
                    icon={Icon.XMarkCircleFilled}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "return" }}
                    onAction={() => {
                      const keep = selected.size > 0 ? selected : new Set([app.bundleId]);
                      return quitMany(
                        apps.filter((a) => !keep.has(a.bundleId)),
                        "Quit",
                        quitApp,
                      );
                    }}
                  />
                  <Action
                    title="Select All"
                    icon={Icon.CheckCircle}
                    shortcut={{ modifiers: ["cmd"], key: "a" }}
                    onAction={() => setSelected(new Set(apps.map((a) => a.bundleId)))}
                  />
                  <Action
                    title="Clear Selection"
                    icon={Icon.Circle}
                    shortcut={{ modifiers: ["cmd", "shift"], key: "a" }}
                    onAction={() => setSelected(new Set())}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section title="This App">
                  <Action
                    title="Hide"
                    icon={Icon.EyeDisabled}
                    shortcut={{ modifiers: ["cmd"], key: "h" }}
                    onAction={() => quitMany([app], "Hide", hideApp)}
                  />
                  <Action
                    title="Force Quit"
                    icon={Icon.Warning}
                    style={Action.Style.Destructive}
                    shortcut={{ modifiers: ["cmd", "opt"], key: "q" }}
                    onAction={() => quitMany([app], "Force quit", forceQuitApp)}
                  />
                  <Action.ShowInFinder path={app.path} />
                  <Action.CopyToClipboard
                    title="Copy Bundle ID"
                    content={app.bundleId}
                    shortcut={Keyboard.Shortcut.Common.Copy}
                  />
                </ActionPanel.Section>
                <ActionPanel.Section>
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={{ modifiers: ["cmd"], key: "r" }}
                    onAction={revalidate}
                  />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
