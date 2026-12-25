import { router } from "../trpc";
import { meRouter } from "./me";
import { publicLeadsRouter } from "./public/leads";
import { publicInvitesRouter } from "./public/invites";
import { publicPortfolioRouter } from "./public/portfolio";
import { publicBlogRouter } from "./public/blog";
import { publicAnalyticsRouter } from "./public/analytics";
import { adminLeadsRouter } from "./admin/leads";
import { adminAnalyticsRouter } from "./admin/analytics";
import { adminTeamRouter } from "./admin/team";
import { adminTasksRouter } from "./admin/tasks";
import { adminMediaRouter } from "./admin/media";
import { adminPortfolioRouter } from "./admin/portfolio";
import { adminBlogRouter } from "./admin/blog";
import { adminSettingsRouter, publicSettingsRouter } from "./admin/settings";
import { adminServicesRouter, publicServicesRouter } from "./admin/services";
import { adminTestimonialsRouter, publicTestimonialsRouter } from "./admin/testimonials";
import { adminCareersRouter, publicCareersRouter } from "./admin/careers";
import { adminCaseStudiesRouter, publicCaseStudiesRouter } from "./admin/case-studies";

export const appRouter = router({
  me: meRouter,
  public: router({
    leads: publicLeadsRouter,
    invites: publicInvitesRouter,
    portfolio: publicPortfolioRouter,
    blog: publicBlogRouter,
    analytics: publicAnalyticsRouter,
    settings: publicSettingsRouter,
    services: publicServicesRouter,
    testimonials: publicTestimonialsRouter,
    careers: publicCareersRouter,
    caseStudies: publicCaseStudiesRouter,
  }),
  admin: router({
    leads: adminLeadsRouter,
    analytics: adminAnalyticsRouter,
    team: adminTeamRouter,
    tasks: adminTasksRouter,
    media: adminMediaRouter,
    portfolio: adminPortfolioRouter,
    blog: adminBlogRouter,
    settings: adminSettingsRouter,
    services: adminServicesRouter,
    testimonials: adminTestimonialsRouter,
    careers: adminCareersRouter,
    caseStudies: adminCaseStudiesRouter,
  }),
});

export type AppRouter = typeof appRouter;
