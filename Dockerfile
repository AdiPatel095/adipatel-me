# The pinned TypeScript compiler, installed from package-lock.json.
FROM node:24.22.2-bookworm-slim AS tools
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund

# Build, test and check the site with the std-only Rust tool. brotli and gzip write the
# precompressed siblings; poppler-utils reads the resume PDF for the checks; node runs tsc.
FROM rust:1.99.1-slim-bookworm AS build
RUN apt-get update \
  && apt-get install -y --no-install-recommends brotli gzip poppler-utils \
  && rm -rf /var/lib/apt/lists/*
COPY --from=tools /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=tools /app/node_modules ./node_modules
COPY . .
RUN cargo test --release --locked \
  && cargo build --release --locked \
  && ./target/release/adipatel-me check

# Serve the checked build from a non-root, read-only-friendly image.
FROM gcr.io/distroless/cc-debian12:nonroot
COPY --from=build /app/dist/ /srv/site/
COPY --from=build /app/target/release/server /server
USER nonroot
EXPOSE 8080
ENTRYPOINT ["/server"]
