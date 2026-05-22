import { jsonError, jsonOk } from "@/lib/api/json";
import { savedLearningPlanSchema } from "@/lib/learning-plan/schema";
import {
  getSavedLearningPlanFilePath,
  readSavedLearningPlan,
  writeSavedLearningPlan
} from "@/lib/learning-plan/storage";

export async function GET() {
  try {
    const savedPlan = await readSavedLearningPlan();

    if (!savedPlan) {
      return Response.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "No saved learning plan found."
          }
        },
        { status: 404 }
      );
    }

    return jsonOk({
      ...savedPlan,
      filePath: getSavedLearningPlanFilePath()
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = savedLearningPlanSchema.parse(await request.json());
    await writeSavedLearningPlan(body);

    return jsonOk({
      ...body,
      filePath: getSavedLearningPlanFilePath()
    });
  } catch (error) {
    return jsonError(error);
  }
}
