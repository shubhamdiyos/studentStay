import LoginForm from '@/components/auth/LoginForm';
import { BadgeCheck, MessagesSquare, ShieldCheck } from 'lucide-react';

export default function LoginPage() {
  return (
    <div className="grid min-h-[calc(100vh-8rem)] lg:grid-cols-2">
      {/* Editorial panel — the product's promise, on pine. */}
      <aside className="hidden bg-primary text-primary-foreground lg:flex lg:flex-col lg:justify-center">
        <div className="mx-auto w-full max-w-md px-10 py-16">
          <h1 className="display-hero text-primary-foreground">
            Welcome back to the board.
          </h1>
          <p className="lede-on-pine mt-4">
            Your enquiries, visits, saved stays and roommate matches — kept
            exactly where you left them.
          </p>
          <ul className="mt-8 space-y-3.5 text-sm text-primary-foreground/85">
            <li className="flex items-start gap-2.5">
              <BadgeCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent" />
              Verified listings carry the date they were physically checked.
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent" />
              Phone numbers stay masked until you choose to share yours.
            </li>
            <li className="flex items-start gap-2.5">
              <MessagesSquare className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent" />
              Every enquiry opens a real chat with the host — no scripts.
            </li>
          </ul>
        </div>
      </aside>
      <div className="flex items-center justify-center px-4 py-12 sm:px-6">
        <div className="w-full max-w-md">
          <LoginForm />
        </div>
      </div>
    </div>
  );
}
