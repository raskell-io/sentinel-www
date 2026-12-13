+++
title = "Zentinel in 2026: From First Release to a Proxy You Can Run"
description = "We started 2026 with crate version 0.2.0 and a repository nine days old. We end it with 98 releases, a Gateway API controller that passes the conformance suite, a pure-Rust ModSecurity engine at 97.7% of the OWASP CRS regression corpus, a gateway for MCP, A2A and LLM traffic, and 166 merged pull requests from people outside the core team. Here is what the year built, and where it leaves Zentinel."
date = 2026-12-29
draft = true
[taxonomies]
tags = ["year-in-review", "release", "agents", "agentic", "waf", "kubernetes", "community"]
+++

On 1 January we tagged 26.01_0, the first release with a calendar version. The
crate was at 0.2.0, the repository was nine days old, and Zentinel was a
promising reverse proxy built on Cloudflare's Pingora with an unusual idea at
its centre: keep policy out of the proxy, and run it in separate *agents* the
proxy calls for each request.

On 11 December we tagged 26.12_16, crate version 0.6.83. In between there were
98 releases, 676 merged pull requests in the main repository, and 227 issues
opened. This post is about what those numbers turned into: the point where
Zentinel stopped being an interesting project and became a proxy you can put in
front of real traffic.

It was also the year agents stopped being only our architecture and became the
traffic itself. That turned out to matter more than we expected in January.

## The core: agents as a protocol, not a plugin API

The agent model is what makes Zentinel different, so it got the deepest work.

**Agent Protocol v2** shipped in January (26.01_4), with connection pooling a
few days later and a WASM runtime for agents that run in-process. By February
v2 was the only protocol: v1 was removed in 26.02_18, across every repository
in the organization.

Through the year the protocol grew into something agents can rely on. Agents
receive their `config { }` block on every connection and are acted on in every
phase, request and response (26.10_8). An agent that restarts is reconnected
(26.10_4), a reload loads added and reconfigured agents (26.10_9), and since
26.12_2 one connection carries many calls at once, which is what took the
ModSecurity agent from one busy core to all of them
([One Core of Ten](@/blog/one-core-of-ten.md)). Agents behind a `client-auth`
listener are now told which client certificate the listener verified
(26.12_15), so an identity agent never has to trust a header.

Agents are written in the language you already use: there are SDKs for Rust,
Go, Python, TypeScript, Elixir, Kotlin and Haskell, and a shared conformance
harness checks them against a reference agent.

## Installing agents: `zentinel bundle`

An agent architecture is only as good as the path to getting agents running.
Since 26.02_14, `zentinel bundle install` fetches a pinned, checksummed set of
agents from a static API at api.zentinelproxy.io: no registry service to run, no
package manager at runtime
([How zentinel bundle Works](@/blog/bundle-command-and-agent-registry.md)). The
bundle now pins two dozen agents, from WAF, auth and rate limiting to GraphQL,
gRPC, SOAP, MQTT, SPIFFE and an AI gateway, and the release notes name the
agent versions each release pins.

## Performance

In January we put Zentinel next to Envoy, HAProxy, nginx and Caddy, then used
the results to remove per-request allocations from the hot path. After three
rounds Zentinel matched or beat every proxy we tested on tail latency
([Benchmarking Zentinel Against the Established Proxies](@/blog/matching-the-competition.md)).
26.01_11 shipped that work.

## A proxy you can trust to ship

**Every release is signed** since 26.02: cosign signatures, SLSA provenance, and
SBOMs in CycloneDX and SPDX, verifiable in a single command
([Zentinel 26.02](@/blog/release-26-02.md)).

**The engine stays current.** Zentinel moved through Pingora 0.7, 0.8, 0.9.0 and
0.9.1 this year. When four Pingora vulnerabilities were disclosed in March,
three of them HTTP request smuggling, Zentinel was already running the patched
code before they went public
([Three HTTP Smuggling CVEs in Pingora](@/blog/pingora-cve-response.md)). The
changes a proxy needs from Pingora now live in a fork published on crates.io as
`zentinel-pingora-*`, rebased on every upstream release
([Why Zentinel Runs on a Fork of Pingora](@/blog/why-we-fork-pingora.md)).

**Dependencies are watched.** Security advisories in rustls, wasmtime, openssl
and others were picked up and shipped within days, usually in a release of
their own.

## Running it in production

Most of the year's releases are the unglamorous work that decides whether a
proxy survives contact with an operations team:

- **Installation**: an install script that sets up a systemd unit, a system
  user and a starter configuration (26.05_2), container images that run agents
  as non-root, and `cargo install zentinel-proxy` working from crates.io.
- **Certificates**: ACME with HTTP-01 and DNS-01 (Cloudflare and Hetzner),
  custom ACME servers and external account binding, per-SNI certificates for
  multi-tenant TLS, ECDSA keys, renewal in the window the CA suggests (ACME
  Renewal Information, RFC 9773), and OCSP stapling on by default.
- **Upstreams**: service discovery from DNS SRV, Consul, Kubernetes or a file;
  active health checks that take failing targets out of rotation; circuit
  breakers, sticky sessions, and retries with backoff.
- **Configuration at scale**: blocks that merge across included files
  ([One Config, Many Files](@/blog/splitting-config-across-files.md)),
  namespaces and services served end to end (26.10_7), and configuration
  checking that reports a wrong key, a misplaced block or an impossible
  setting when the configuration loads, in `zentinel test` and on every reload.
- **Lifecycle**: reloads without dropping connections, graceful drain on
  SIGTERM, log reopening on SIGUSR1, and scoped cache purges per namespace and
  host.
- **Observability**: Prometheus metrics on their own server, OpenTelemetry
  tracing, and a `Cache-Status` header that composes with the caches in front
  of and behind Zentinel.

You can try all of it without installing anything: the
[playground](https://zentinelproxy.io/playground/) runs the real configuration
parser and validator in your browser.

## Kubernetes: the Gateway API

When the NGINX Ingress Controller stopped receiving releases in March, we
started a Gateway API controller for Zentinel
([NGINX Ingress Is Dead](@/blog/nginx-ingress-is-dead.md)). Since 26.12_9 it
passes the Gateway API conformance suite, serves each Gateway's certificates by
SNI on HTTPS listeners, and supports headless Services as backends. The
[`zentinel-gateway` Helm chart](https://github.com/zentinelproxy/zentinel/tree/main/deploy/helm/zentinel-gateway)
installs it.

## A WAF engine of our own

**zentinel-modsec** is a ModSecurity engine written from scratch in Rust that
runs the stock OWASP Core Rule Set. It is now at version 0.19.0, and it passes
**5,063 of 5,184 runnable cases (97.7%)** of the CRS regression corpus. CI runs
the corpus on every push and fails if that number moves in either direction,
so the figure is measured, not claimed. On the full CRS it is about three
times faster than libmodsecurity
([Zero-Cost Until You Clone](@/blog/zero-cost-until-you-clone.md)).

To compare WAF engines fairly we also built
[wafworth](https://github.com/zentinelproxy/wafworth), an open WAF test
framework with 598 attack payloads across 18 OWASP-aligned categories
([598 Attack Payloads, Three WAF Engines, One Verdict](@/blog/waf-agent-comparison.md)).

Zentinel ships three WAF agents: the pure-Rust ZentinelSec agent built on
zentinel-modsec, a libmodsecurity agent for teams that want the C++ reference
engine, and a native WAF agent with its own compiled-in rule set and no C
dependencies.

## Agent traffic is traffic

In 2026 software agents became a real share of what crosses a proxy: agents
calling tools over MCP, agents talking to agents over A2A, and prompts billed
by the token. A proxy is the natural place to govern all three, so Zentinel
learned to speak them
([A Gateway for Agentic Protocols](@/blog/the-gateway-for-agentic-protocols.md)).

Today Zentinel:

- **gates MCP tool by tool**: per-tool metrics and rate limits, tool lists cut
  to what the route permits, an MCP-native health check, and one route that
  fronts several MCP servers as a single endpoint;
- **authorizes MCP callers**: routes act as OAuth protected resources, callers
  get per-tool grants, Zentinel holds the upstream credentials so agents never
  see them, and every tool call writes an audit event (26.11_13);
- **applies the same policy to A2A** as to MCP;
- **governs LLM traffic on inference routes**: token limits and budgets per
  tenant counted from real usage, virtual keys mapped to a tenant, a provider
  credential and a model allowlist, failover between providers, and an
  exact-match response cache.

We also published the attack that shaped how Zentinel reads MCP: a header that
says one tool while the body calls another
([Header Says Read, Body Says Delete](@/blog/header-says-read-body-says-delete.md)).
The full picture of what works today is in
[Agent Traffic Is Traffic](@/blog/agent-traffic-is-traffic.md).

## Fleets: the control plane

For more than a handful of proxies, the
[Zentinel Control Plane](@/blog/introducing-control-plane.md) distributes
configuration, orchestrates rollouts and shows each node's state live. It is
built on Elixir and Phoenix LiveView.

## The people

A proxy becomes viable when other people start betting on it. This year 166
pull requests from contributors outside the core team were merged across the
organization, and outside reports opened many of the issues that led to the
year's most important fixes.

Thank you to everyone whose pull requests landed this year:
[dai-yamashita](https://github.com/dai-yamashita),
[phihos](https://github.com/phihos),
[Curious-r](https://github.com/Curious-r),
[PQCrypta](https://github.com/PQCrypta),
[Fizcko](https://github.com/Fizcko),
[timgoh0](https://github.com/timgoh0),
[trawor](https://github.com/trawor),
[ChrisJr404](https://github.com/ChrisJr404),
[DorianNiemiecSVRJS](https://github.com/DorianNiemiecSVRJS) and
[TechnologyClassroom](https://github.com/TechnologyClassroom). And to everyone
who took the time to file a precise report, including
[wprimadi](https://github.com/wprimadi),
[IndiaLima67](https://github.com/IndiaLima67),
[LordKalEl](https://github.com/LordKalEl),
[Rain-kl](https://github.com/Rain-kl) and
[silvenlily](https://github.com/silvenlily): a good bug report is a
contribution, and several of this year's posts started as one.

## Where this leaves Zentinel

At the start of the year Zentinel was a proxy with a good idea. At the end of
it, it installs in one command, renews its own certificates, discovers its
upstreams, runs in Kubernetes behind the Gateway API, signs every release,
ships a WAF engine of its own, and governs the agent traffic that is
becoming a large part of the web.

Some of what we are working toward next is already tracked in the open: HTTP/3,
streaming large bodies to agents with flow control, and readiness of the agent
and AI gateway stack as a whole. If you run Zentinel, or are deciding whether
to, we would like to hear what you need from it in 2027:
[open an issue](https://github.com/zentinelproxy/zentinel/issues) or start a
discussion.

Thank you for a remarkable first full year.
