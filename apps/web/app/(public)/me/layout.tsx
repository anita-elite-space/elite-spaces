import { AccountShell } from '@/components/AccountShell';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AccountShell>{children}</AccountShell>;
}
