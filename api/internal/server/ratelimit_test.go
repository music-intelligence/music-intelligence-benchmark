package server

import (
	"net/http/httptest"
	"testing"
	"time"
)

func TestRateLimiter(t *testing.T) {
	l := &rateLimiter{hits: map[string]*rateWindow{}}
	now := time.Now()
	for i := range 3 {
		if ok, _ := l.take("k", 3, time.Hour, now); !ok {
			t.Fatalf("request %d refused within the budget", i+1)
		}
	}
	if ok, wait := l.take("k", 3, time.Hour, now.Add(time.Minute)); ok || wait != 59*time.Minute {
		t.Fatalf("over budget: ok=%v wait=%v", ok, wait)
	}
	if ok, _ := l.take("other", 3, time.Hour, now); !ok {
		t.Fatal("another client shares the budget")
	}
	if ok, _ := l.take("k", 3, time.Hour, now.Add(time.Hour)); !ok {
		t.Fatal("a new window did not reset the budget")
	}
}

func TestClientAddr(t *testing.T) {
	cases := []struct{ remote, xff, want string }{
		{"203.0.113.5:4000", "", "203.0.113.5"},
		{"203.0.113.5:4000", "198.51.100.1", "203.0.113.5"},          // a client cannot claim another address
		{"127.0.0.1:5000", "10.0.0.9, 198.51.100.7", "198.51.100.7"}, // behind the proxy: the entry it added
		{"[2001:db8:1:2:3:4:5:6]:443", "", "2001:db8:1:2::/64"},      // IPv6 per /64
		{"[::1]:5000", "2001:db8:aa:bb:1::2", "2001:db8:aa:bb::/64"},
	}
	for _, c := range cases {
		r := httptest.NewRequest("GET", "/", nil)
		r.RemoteAddr = c.remote
		if c.xff != "" {
			r.Header.Set("X-Forwarded-For", c.xff)
		}
		if got := clientAddr(r); got != c.want {
			t.Errorf("%s + %q: got %s, want %s", c.remote, c.xff, got, c.want)
		}
	}
}
