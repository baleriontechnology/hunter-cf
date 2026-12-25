import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../api/src/routers/index";

export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;
export type LeadListItem = RouterOutputs["admin"]["leads"]["list"]["items"][number];
export type LeadDetail = RouterOutputs["admin"]["leads"]["get"];
export type PortfolioItem = RouterOutputs["admin"]["portfolio"]["list"]["items"][number];
export type BlogPost = RouterOutputs["admin"]["blog"]["list"]["items"][number];
export type TeamMember = RouterOutputs["admin"]["team"]["list"]["items"][number];
export type TaskItem = RouterOutputs["admin"]["tasks"]["list"]["items"][number];
export type AnalyticsRange = RouterInputs["admin"]["analytics"]["trafficByDay"];
export type UploadSignature = RouterOutputs["admin"]["media"]["signUpload"];
