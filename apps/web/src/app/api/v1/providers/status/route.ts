import { NextResponse } from "next/server";
import { getPaymentGatewayStatus } from "@/lib/paymentGateway";
import { getSmsGatewayStatus } from "@/lib/smsGateway";

export async function GET() {
  return NextResponse.json(
    {
      sms: getSmsGatewayStatus(),
      payment: getPaymentGatewayStatus(),
    },
    { status: 200 },
  );
}
