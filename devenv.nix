{ pkgs, ... }:

{
  # Node 24 (LTS) with npm; dependencies are installed automatically on `devenv shell`.
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_24;
    npm.enable = true;
    npm.install.enable = true;
  };

  # git is needed by the data importer (sparse clone of Gloomhaven Secretariat).
  packages = [ pkgs.git ];

  scripts = {
    import-data.exec = ''npm run import-data "$@"'';
    check.exec = ''npm run lint && npm test && npm run build'';
    docker-build.exec = ''
      if command -v docker >/dev/null; then engine=docker; else engine=podman; fi
      # podman drops HEALTHCHECK unless it builds in Docker format
      if [ "$engine" = podman ]; then set -- --format docker "$@"; fi
      $engine build -t frosthaven-companion "$@" .
    '';
    docker-run.exec = ''
      if command -v docker >/dev/null; then engine=docker; else engine=podman; fi
      # party data lives in the named volume, so it survives new images
      $engine run --rm -p 8080:8080 -v frosthaven-data:/data frosthaven-companion
    '';
  };

  # `devenv up`: dev server reachable from other devices (e.g. an iPad on the same Wi-Fi),
  # plus the sync server (port 8787, data in .data/) that the dev server forwards /api to.
  processes.dev.exec = "npm run dev -- --host";
  processes.server.exec = "npm run dev:server";

  enterShell = ''
    if [ ! -f src/data/fh.generated.json ] || [ ! -d public/images ]; then
      echo "Game data missing: run 'import-data' first."
    fi
    echo "Frosthaven Companion: devenv up (dev + sync server) · check (lint, test, build) · import-data · docker-build / docker-run"
  '';

  # `devenv test`
  enterTest = ''
    npm run lint
    npm test
    npm run build
  '';
}
