import { PortalDataProvider } from "@/components/portal/PortalDataProvider";
import { PortalShell } from "@/components/portal/PortalShell";

// /portal and /portal/case read the file once and share it. /portal/claim lives
// outside this group on purpose: it must not touch the file before the invite is claimed.
export default function PortalMainLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalDataProvider>
      <PortalShell>{children}</PortalShell>
    </PortalDataProvider>
  );
}
