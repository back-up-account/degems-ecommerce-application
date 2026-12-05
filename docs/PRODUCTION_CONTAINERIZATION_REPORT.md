# DEGEMS Production Containerization

The deployment architecture, current container asset inventory, standardized Dockerfiles, reverse-proxy configuration, observability setup, known coverage gaps, recovery analysis, and deployment blockers are maintained in [PRODUCTION_DEPLOYMENT_READINESS_REPORT.md](./PRODUCTION_DEPLOYMENT_READINESS_REPORT.md).

Use `docker-compose.production.yml` as the consolidated production stack. PostgreSQL remains external. Do not use the removed legacy Dockerfiles, `docker-compose.yml`, or Nginx template configs.
