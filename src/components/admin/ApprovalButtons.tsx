import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { adminSetApproval } from "@/lib/admin.functions";
import { accountName, type AdminAccount } from "@/lib/admin-accounts";
import { callServer } from "@/lib/call-server";

/** Approve or reject a request. Both email the business, so rejecting asks first. */
export function ApprovalButtons({ account, onDone }: { account: AdminAccount; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const rejected = account.approval_status === "rejected";

  const decide = async (status: "approved" | "rejected") => {
    setBusy(true);
    try {
      const { emailed } = await callServer(adminSetApproval({ data: { userId: account.id, status } }));
      const done = status === "approved" ? "Approved" : "Rejected";
      if (emailed) toast.success(`${done}. ${accountName(account)} was emailed.`);
      else toast.warning(`${done}, but the email to ${account.email} could not be sent.`);
      setConfirming(false);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save this");
    }
    setBusy(false);
  };

  return (
    <div className="flex shrink-0 gap-2">
      {!rejected && <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirming(true)} className="rounded-lg">Reject</Button>}
      <Button size="sm" disabled={busy} onClick={() => void decide("approved")} className="rounded-lg">
        {busy && !confirming && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}Approve
      </Button>
      <AlertDialog open={confirming} onOpenChange={(open) => { if (!open && !busy) setConfirming(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject {accountName(account)}?</AlertDialogTitle>
            <AlertDialogDescription>They get an email saying the request was not approved. You can still approve them later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy} className="rounded-xl">Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void decide("rejected"); }} className="rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Reject
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
