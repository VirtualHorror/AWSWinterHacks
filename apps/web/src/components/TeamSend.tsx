import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function TeamSend({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className="min-h-14 rounded bg-primary px-6 text-lg font-bold text-primary-foreground hover:brightness-110"
        >
          Send to team phone
        </button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Send a real Telegram drill?</DialogTitle>
          <DialogDescription>
            This sends the Y-05 training hold to the one registered driver and starts the 35-second
            acknowledgement window. Confirm the driver has consented and is parked. The notice expires after
            90 seconds.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <button type="button" className="min-h-12 rounded border px-5 hover:bg-accent">
              Cancel
            </button>
          </DialogClose>
          <DialogClose asChild>
            <button
              type="button"
              disabled={disabled}
              className="min-h-12 rounded bg-primary px-5 font-bold text-primary-foreground hover:brightness-110"
              onClick={onConfirm}
            >
              Send Telegram drill
            </button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
