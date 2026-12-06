package server

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

// localPath never sends the browser to another site after signing in.
func TestLocalPath(t *testing.T) {
	for in, want := range map[string]string{
		"": "/", "/battle": "/battle", "/settings?x=1": "/settings?x=1",
		"//evil.example": "/", "/\\evil.example": "/", "https://evil.example": "/", "evil": "/", "/a\r\nSet-Cookie: x": "/",
	} {
		if got := localPath(in); got != want {
			t.Errorf("localPath(%q) = %q, want %q", in, got, want)
		}
	}
}

// exchange sends the code, verifier and client credentials the way each provider wants them.
func TestExchange(t *testing.T) {
	for _, basic := range []bool{false, true} {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_ = r.ParseForm()
			user, pass, hasBasic := r.BasicAuth()
			id, secret := r.PostForm.Get("client_id"), r.PostForm.Get("client_secret")
			if basic {
				id, secret = user, pass
			}
			if hasBasic != basic || id != "cid" || secret != "sec ret" || r.PostForm.Get("code") != "c0de" ||
				r.PostForm.Get("code_verifier") != "v" || r.PostForm.Get("redirect_uri") != "https://x/cb" {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"error":"bad"}`))
				return
			}
			_, _ = w.Write([]byte(`{"access_token":"tok","token_type":"bearer"}`))
		}))
		p := provider{ID: "test", TokenURL: srv.URL, BasicAuth: basic}
		tok, err := exchange(context.Background(), p, ProviderKeys{"cid", "sec ret"}, "c0de", "v", "https://x/cb")
		srv.Close()
		if err != nil || tok != "tok" {
			t.Fatalf("basic=%v: token %q, err %v", basic, tok, err)
		}
	}
}

func TestLocalPathAuthPages(t *testing.T) {
	for _, in := range []string{"/signup", "/signin", "/signup/", "/signin?next=/x", "/signup#top"} {
		if got := localPath(in); got != "/" {
			t.Errorf("localPath(%q) = %q, want /", in, got)
		}
	}
	if got := localPath("/signups"); got != "/signups" {
		t.Errorf("localPath(/signups) = %q", got)
	}
}
