import { z } from "zod";
import { withErrorHandling } from "@/lib/api/handler";
import { Forbidden, ok } from "@/lib/api/response";
import { parseBody } from "@/lib/api/validate";
import { requireUser } from "@/lib/auth/session";
import { restartDraft } from "@/lib/services/practice";

const schema = z.object({
  expectedUid: z.string().min(1).optional(),
  mode: z.string().optional().nullable(),
  parts: z.array(z.coerce.number()).optional().nullable(),
  durationMinutes: z.coerce.number().optional().nullable(),
  expectedStartedAtMillis: z.number().int().positive().nullable().optional(),
  requestId: z.string().uuid(),
});

export const POST = withErrorHandling(async (req, ctx) => {
  const user = await requireUser();
  const params = await ctx.params;
  const testId = Number(params.testId);
  const body = await parseBody(req, schema);
  if (body.expectedUid && body.expectedUid !== user.uid) {
    throw Forbidden("Tài khoản đã thay đổi. Đăng nhập lại trước khi làm lại bài thi.");
  }
  return ok(await restartDraft(user.uid, testId, body));
});
