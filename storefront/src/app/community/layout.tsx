import type { ReactNode } from "react";
import OwlNotificationListener from "@/components/community/owl-notification-listener";

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <OwlNotificationListener />
      {children}
    </>
  );
}
