"use client";

import { useState } from "react";
import { copyInviteLink } from "./DashboardFun";
import { ghostButtonClass } from "./SettingsSection";

/** Copies the sign-up link: teammates on the same tracker workspace join the team by themselves. */
export default function InviteButton({ className = ghostButtonClass }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  const invite = async () => {
    if (await copyInviteLink()) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };
  return (
    <button type="button" onClick={invite} className={className}>
      {copied ? "Link copied" : "Invite"}
    </button>
  );
}
