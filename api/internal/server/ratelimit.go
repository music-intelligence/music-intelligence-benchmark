package server

// Rate limits for what anyone can do without an account: start a guest,
// begin or finish a passkey ceremony, use a sign-in link, check a username,
// register an OAuth app or fetch tokens. Each is a fixed budget per client
// address and window, kept in memory (one API process); a restart forgets
// them, which only ever errs on the side of letting people in.

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type rateWindow struct {
	start time.Time
	n     int
}

type rateLimiter struct {
	mu    sync.Mutex
	hits  map[string]*rateWindow
	swept time.Time
}

var limits = &rateLimiter{hits: map[string]*rateWindow{}}

// take counts one request for key and says whether it fits in n per window,
// and if not, how long until the window ends.
func (l *rateLimiter) take(key string, n int, window time.Duration, now time.Time) (bool, time.Duration) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if now.Sub(l.swept) > time.Minute {
		for k, w := range l.hits {
			if now.Sub(w.start) > 24*time.Hour {
				delete(l.hits, k)
			}
		}
		l.swept = now
	}
	w := l.hits[key]
	if w == nil || now.Sub(w.start) >= window {
		w = &rateWindow{start: now}
		l.hits[key] = w
	}
	if w.n >= n {
		return false, w.start.Add(window).Sub(now)
	}
	w.n++
	return true, 0
}

// clientAddr: who is asking. Behind the reverse proxy on this machine the
// address is the proxy's, so the last X-Forwarded-For entry (the one the
// proxy added) is used; that header is ignored from anywhere else. IPv6
// addresses count per /64, the block one connection usually holds.
func clientAddr(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	if ip != nil && ip.IsLoopback() {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			parts := strings.Split(xff, ",")
			if fwd := net.ParseIP(strings.TrimSpace(parts[len(parts)-1])); fwd != nil {
				ip = fwd
			}
		}
	}
	if ip == nil {
		return host
	}
	if ip.To4() == nil {
		return ip.Mask(net.CIDRMask(64, 128)).String() + "/64"
	}
	return ip.String()
}

// allow spends one request of the named budget for this client; past it, it
// answers 429 with Retry-After and returns false.
func (s *Server) allow(w http.ResponseWriter, r *http.Request, name string, n int, window time.Duration) bool {
	ok, wait := limits.take(name+"|"+clientAddr(r), n, window, time.Now())
	if ok {
		return true
	}
	secs := int(wait.Seconds()) + 1
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	s.log.Warn("rate limited", "limit", name, "client", clientAddr(r))
	writeErr(w, http.StatusTooManyRequests, "rate_limited", "Too many attempts from here. Please wait a little and try again.")
	return false
}

// Budgets per client address.
const (
	limitGuests       = 20 // new guest accounts per hour
	limitRegister     = 10 // passkey registrations begun per hour
	limitLogin        = 60 // sign-ins begun per hour
	limitFinish       = 60 // ceremonies finished per hour (register or login)
	limitLinks        = 20 // sign-in link uses per hour
	limitUsernames    = 120
	limitOAuthClients = 10 // apps registered per hour
	limitOAuthTokens  = 120
)
