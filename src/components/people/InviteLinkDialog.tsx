import { Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The secret link, for sending by hand when email isn't the best way to reach someone. */
export function InviteLinkDialog({ name, url, joined, onClose }: { name: string; url: string; joined: boolean; onClose: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it yourself.");
    }
  };
  const message = joined ? `Choose a new Skedjual password here: ${url}` : `Here is your Skedjual invitation. Open it to choose a password: ${url}`;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="glass-strong max-w-md">
        <DialogHeader>
          <DialogTitle>{joined ? "New password link" : "Invitation link"} for {name}</DialogTitle>
          <DialogDescription>Send it only to {name}. It works once, for 7 days, and replaces any earlier link.</DialogDescription>
        </DialogHeader>
        <Input readOnly aria-label="Link" value={url} onFocus={(e) => e.currentTarget.select()} className="rounded-xl" />
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" onClick={() => void copy()} className="rounded-xl"><Copy className="mr-2 h-4 w-4" /> Copy link</Button>
          <Button asChild variant="outline" className="rounded-xl"><a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><MessageCircle className="mr-2 h-4 w-4" /> WhatsApp</a></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
