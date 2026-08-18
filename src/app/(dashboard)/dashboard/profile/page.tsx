import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Mail, ShieldCheck, CalendarDays, UserCircle } from "lucide-react";
import { format } from "date-fns";

// A simple, read-only profile — available to every role, but the only
// /dashboard/* page a CASHIER can reach (see middleware.ts). Deliberately
// does not expose role changes, user management, or system settings; a
// self-service password change is a bigger security surface (needs current-
// password verification, not just re-using the admin PUT endpoint) and
// isn't implemented here.
export default async function ProfilePage() {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true, role: true, avatar: true, isActive: true, createdAt: true },
  });

  if (!user) {
    redirect("/login");
  }

  const initials = user.name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase();

  return (
    <div className="space-y-6 animate-fade-in max-w-xl">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
        <p className="text-muted-foreground">Your account information</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarFallback className="bg-primary/10 text-primary text-xl font-semibold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div>
              <CardTitle className="text-xl">{user.name}</CardTitle>
              <Badge variant="secondary" className="mt-1">
                {user.role}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Separator />
          <div className="flex items-center gap-3 text-sm">
            <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Email</span>
            <span className="ml-auto font-medium">{user.email}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <ShieldCheck className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Role</span>
            <span className="ml-auto font-medium">{user.role}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <UserCircle className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Status</span>
            <span className="ml-auto font-medium">{user.isActive ? "Active" : "Inactive"}</span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Member since</span>
            <span className="ml-auto font-medium">{format(user.createdAt, "MMM d, yyyy")}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
