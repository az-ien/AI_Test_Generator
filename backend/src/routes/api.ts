import { Router, type NextFunction, type Request, type Response } from "express";
import {
  createExecution,
  createProject,
  createScan,
  downloadProject,
  generateCode,
  generateTestCases,
  getArtifact,
  getDashboard,
  getStatus,
  getExecution,
  getHistory,
  getProject,
  getScan,
  listFiles,
  listProjects,
  listTestCases,
  patchTestCase,
  regenerateCase,
  streamExecution,
  streamScan,
  updateFile,
} from "../controllers/api-controller.js";

function asyncHandler(handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) {
  return (req: Request, res: Response, next: NextFunction) => {
    void handler(req, res, next).catch(next);
  };
}

export const apiRouter = Router();

apiRouter.get("/status", asyncHandler(getStatus));
apiRouter.get("/dashboard", asyncHandler(getDashboard));
apiRouter.get("/projects", asyncHandler(listProjects));
apiRouter.post("/projects", asyncHandler(createProject));
apiRouter.get("/projects/:id", asyncHandler(getProject));
apiRouter.get("/projects/:id/test-cases", asyncHandler(listTestCases));
apiRouter.get("/projects/:id/files", asyncHandler(listFiles));
apiRouter.get("/projects/:id/history", asyncHandler(getHistory));
apiRouter.get("/projects/:id/download", asyncHandler(downloadProject));
apiRouter.post("/scans", asyncHandler(createScan));
apiRouter.get("/scans/:id", asyncHandler(getScan));
apiRouter.get("/scans/:id/events", streamScan);
apiRouter.post("/test-cases/generate", asyncHandler(generateTestCases));
apiRouter.patch("/test-cases/:id", asyncHandler(patchTestCase));
apiRouter.post("/test-cases/:id/regenerate", asyncHandler(regenerateCase));
apiRouter.post("/tests/generate-code", asyncHandler(generateCode));
apiRouter.patch("/files/:id", asyncHandler(updateFile));
apiRouter.post("/executions", asyncHandler(createExecution));
apiRouter.get("/executions/:id", asyncHandler(getExecution));
apiRouter.get("/executions/:id/events", streamExecution);
apiRouter.get("/artifacts", asyncHandler(getArtifact));
