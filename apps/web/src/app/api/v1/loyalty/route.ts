import { NextRequest, NextResponse } from "next/server";
import { getRequestAppUser } from "@/lib/firebaseServerAuth";
import { isPrismaPersistenceEnabled, prisma } from "@/lib/prisma";

export async function GET(_request: NextRequest) {
  const user = await getRequestAppUser(_request);
  if (!user) return NextResponse.json({ code: "UNAUTHORIZED", message: "Loyalty hesabını görmək üçün daxil olun.", details: [] }, { status: 401 });
  if (!isPrismaPersistenceEnabled()) return NextResponse.json({ code: "PERSISTENCE_DISABLED", message: "Loyalty üçün PostgreSQL aktiv olmalıdır.", details: [] }, { status: 503 });
  const dbUser = await prisma.user.findUnique({ where: { phone: user.phone }, select: { id: true } });
  if (!dbUser) return NextResponse.json({ account: { pointsBalance: 0, lifetimePoints: 0 }, transactions: [] });
  const account = await prisma.loyaltyAccount.upsert({
    where: { userId: dbUser.id },
    create: { userId: dbUser.id },
    update: {},
  });
  const transactions = await prisma.loyaltyTransaction.findMany({
    where: { accountId: account.id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, type: true, points: true, description: true, createdAt: true },
  });
  return NextResponse.json({ account, transactions, program: { name: "IS-TAG Rewards", redemptionEnabled: false } });
}
