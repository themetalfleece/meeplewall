# 0001. One server, containers

- **Date:** 2026-12-15
- **Status:** accepted

## Context

Meeplewall has three processes (web, sync worker, image processor), Postgres and object storage. Each app already has a Dockerfile.

## Numbers on the day

- Traffic: unknown; a hobby site, estimated in the hundreds of visits a day at first.
- Budget: a single small server.
- Operators: one person.

## Options

|                                | Containers on one server                                            | Managed platform per app                |
| ------------------------------ | ------------------------------------------------------------------- | --------------------------------------- |
| Meets which numbers            | Builds the existing Dockerfiles; one bill; Postgres beside the apps | Scales each process                     |
| Fails or strains which numbers | One machine is a single point of failure                            | Three or more bills; a managed Postgres |
| New things to operate          | The server                                                          | Several dashboards                      |
| Cost at the stated volume      | One server                                                          | Higher at any volume                    |
| What breaks when it is down    | Everything                                                          | One app                                 |
| Cost to change later           | Low: the images are portable                                        | Medium                                  |

## Decision

One replica of each app on one server, each built from its Dockerfile at the repo root. Production and local development only, no staging. Which host and which tool runs the containers is the operator's choice and is not recorded here: the code must not depend on either.

## Consequences

A server outage takes the whole site down, which is accepted for a hobby site.

## Revisit when

Traffic outgrows one server, or downtime starts to matter to visitors.
