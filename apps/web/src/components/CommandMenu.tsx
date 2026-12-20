import { useEffect } from "react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Activity, CloudSun, History, Languages, MapPin, Send, ShieldAlert } from "lucide-react";

interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectReplay: () => void;
  onSelectLive: () => void;
  onToggleLanguage: () => void;
  onSendDrill?: () => void;
  onTryEarlyClose?: () => void;
  onToggleActivity: () => void;
  onInspectMathura: () => void;
  onStep0930: () => void;
}

export function CommandMenu({
  open,
  onOpenChange,
  onSelectReplay,
  onSelectLive,
  onToggleLanguage,
  onSendDrill,
  onTryEarlyClose,
  onToggleActivity,
  onInspectMathura,
  onStep0930,
}: CommandMenuProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  const run = (fn: () => void) => {
    fn();
    onOpenChange(false);
  };

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="KohraGuard dispatch commands"
      description="Switch scenarios, inspect waypoints, test Cedar policy, or open activity."
    >
      <CommandInput placeholder="Type a dispatch command..." />
      <CommandList>
        <CommandEmpty>No matching dispatch command.</CommandEmpty>
        <CommandGroup heading="Scenario & Evidence">
          <CommandItem onSelect={() => run(onSelectReplay)}>
            <History />
            <span>Open 05:15 replay (15 Dec 2025 archive)</span>
          </CommandItem>
          <CommandItem onSelect={() => run(onSelectLive)}>
            <CloudSun />
            <span>Check live Open-Meteo 4-area model</span>
          </CommandItem>
          <CommandItem onSelect={() => run(onInspectMathura)}>
            <MapPin />
            <span>Inspect Mathura limiting waypoint (80 m)</span>
          </CommandItem>
          <CommandItem onSelect={() => run(onStep0930)}>
            <History />
            <span>Reveal 09:30 IST archive hindsight counterexample</span>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Dispatch Drill & Policy">
          {onSendDrill && (
            <CommandItem onSelect={() => run(onSendDrill)}>
              <Send />
              <span>Send hold to browser demo inbox (90 s rehearsal)</span>
            </CommandItem>
          )}
          {onTryEarlyClose && (
            <CommandItem onSelect={() => run(onTryEarlyClose)}>
              <ShieldAlert />
              <span>Try early close (Cedar ResolveDrill check)</span>
            </CommandItem>
          )}
          <CommandItem onSelect={() => run(onToggleActivity)}>
            <Activity />
            <span>Toggle AWS activity &amp; 6-tile Koto pipeline drawer</span>
          </CommandItem>
          <CommandItem onSelect={() => run(onToggleLanguage)}>
            <Languages />
            <span>Switch language (EN / हिन्दी)</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
