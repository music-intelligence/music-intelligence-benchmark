// Command api serves the MIB HTTP API.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/music-intelligence/music-intelligence-benchmark/api/internal/server"
)

func main() {
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	cfg := server.Config{
		Listen:      env("LISTEN", "127.0.0.1:8787"),
		DatabaseURL: env("DATABASE_URL", "postgres://mib@localhost:54329/mib?sslmode=disable"),
		MediaDir:    env("MEDIA_DIR", "../.data/media"),
		// mib's local generation manifests, so editors see takes made but not imported yet.
		GenerationDir: env("GENERATION_DIR", "../generation"),
		RPID:          env("RP_ID", "localhost"),
		RPName:        env("RP_NAME", "Music Intelligence Benchmark"),
		Origins:       strings.Split(env("ORIGINS", "http://localhost:5173"), ","),
		CookieSecure:  env("COOKIE_SECURE", "false") == "true",
		Social: map[string]server.ProviderKeys{
			"github":  {ClientID: os.Getenv("GITHUB_CLIENT_ID"), ClientSecret: os.Getenv("GITHUB_CLIENT_SECRET")},
			"google":  {ClientID: os.Getenv("GOOGLE_CLIENT_ID"), ClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET")},
			"spotify": {ClientID: os.Getenv("SPOTIFY_CLIENT_ID"), ClientSecret: os.Getenv("SPOTIFY_CLIENT_SECRET")},
		},
		SessionTTL: 30 * 24 * time.Hour,
		// Rate votes in the background (JOBS=false leaves the queue to another process).
		Jobs: env("JOBS", "true") == "true",
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	srv, err := server.New(ctx, cfg, log)
	if err != nil {
		log.Error("startup failed", "err", err)
		os.Exit(1)
	}
	defer srv.Close()

	httpSrv := &http.Server{Addr: cfg.Listen, Handler: srv.Handler(), ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdown)
	}()
	log.Info("api listening", "addr", cfg.Listen, "rp_id", cfg.RPID, "origins", cfg.Origins)
	if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		log.Error("server failed", "err", err)
		os.Exit(1)
	}
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
