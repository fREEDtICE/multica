package provision

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/multica-ai/multica/server/internal/cloudruntime"
)

// nodeMux mirrors the handler's proxy contract at the transport boundary: each
// route calls the same cloudRuntimeProxy.Do method the real Multica handler
// uses and writes the response unchanged. It proves the built-in provisioner
// is a drop-in backend over real HTTP without needing the database-gated
// handler test suite.
func nodeMux(p *LocalProvisioner) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/v1/nodes", func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		resp, err := p.Do(r.Context(), cloudruntime.Request{
			Method: r.Method, Path: "/api/v1/nodes", UserID: r.Header.Get("X-User-ID"), Body: body,
		})
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		for k, vs := range resp.Header {
			for _, v := range vs {
				w.Header().Add(k, v)
			}
		}
		w.WriteHeader(resp.StatusCode)
		w.Write(resp.Body)
	})
	return mux
}

func TestNodeContractOverHTTP(t *testing.T) {
	for _, providerName := range []string{ProviderAWS, ProviderAliyun} {
		t.Run(providerName, func(t *testing.T) {
			statePath := filepath.Join(t.TempDir(), "nodes.json")
			p, handle := NewFakeProvisionerHandle(t, providerName, statePath)
			accountID := VerifyFakeAccount(t, p, providerName)
			server := httptest.NewServer(nodeMux(p))
			defer server.Close()

			post := func(payload map[string]any) (int, map[string]any) {
				payload["account_id"] = accountID
				raw, _ := json.Marshal(payload)
				req, _ := http.NewRequestWithContext(context.Background(), http.MethodPost,
					server.URL+"/api/v1/nodes", bytes.NewReader(raw))
				req.Header.Set("X-User-ID", fakeOwner)
				resp, err := http.DefaultClient.Do(req)
				if err != nil {
					t.Fatalf("http post: %v", err)
				}
				defer resp.Body.Close()
				var out map[string]any
				json.NewDecoder(resp.Body).Decode(&out)
				return resp.StatusCode, out
			}

			status, node := post(map[string]any{"provider": providerName, "name": "http-node"})
			if status != http.StatusCreated || node["status"] != StatusRunning {
				t.Fatalf("expected 201 running, got %d %v", status, node)
			}
			instanceID, _ := node["instance_id"].(string)
			if instanceID == "" || handle.Launches() != 1 {
				t.Fatalf("expected one launch, got launches=%d node=%v", handle.Launches(), node)
			}

			// Idempotent retry over real HTTP returns the same instance.
			if _, again := post(map[string]any{"provider": providerName, "name": "http-node"}); again["instance_id"] != instanceID {
				t.Fatalf("retry changed the instance: %v", again)
			}
			if handle.Launches() != 1 {
				t.Fatalf("retry opened a second instance: %d", handle.Launches())
			}

			// Collection fields must stay non-null on both the create response
			// and the list: the web client parses tags/metadata as objects and
			// events as an array, and one null field drops the whole list.
			assertNodeCollections(t, "create", node)
			listResp, err := http.Get(server.URL + "/api/v1/nodes")
			if err != nil {
				t.Fatalf("http list: %v", err)
			}
			defer listResp.Body.Close()
			var listed []map[string]any
			if err := json.NewDecoder(listResp.Body).Decode(&listed); err != nil || len(listed) != 1 {
				t.Fatalf("list decode: err=%v nodes=%v", err, listed)
			}
			assertNodeCollections(t, "list", listed[0])

			// Authorization fault maps to HTTP 403 and bills nothing new.
			handle.SetAuthFailure(true)
			if status, body := post(map[string]any{"provider": providerName, "name": "denied-http"}); status != http.StatusForbidden {
				t.Fatalf("expected 403 on insufficient authorization, got %d %v", status, body)
			}
			handle.SetAuthFailure(false)
		})
	}
}

func assertNodeCollections(t *testing.T, where string, node map[string]any) {
	t.Helper()
	for _, field := range []string{"tags", "metadata"} {
		if _, ok := node[field].(map[string]any); !ok {
			t.Fatalf("%s: %s must serialize as an object, got %#v", where, field, node[field])
		}
	}
	if _, ok := node["events"].([]any); !ok {
		t.Fatalf("%s: events must serialize as an array, got %#v", where, node["events"])
	}
}

// TestNodeListNormalizesLegacyNullCollections covers state written before the
// collections were normalized: an existing nodes.json with null fields must
// still serve the list contract the web client parses.
func TestNodeListNormalizesLegacyNullCollections(t *testing.T) {
	statePath := filepath.Join(t.TempDir(), "nodes.json")
	legacy := `[{"id":"crn-legacy","owner_id":"u1","instance_id":"i-legacy",` +
		`"region":"us-east-1","instance_type":"t3.micro","image_id":"ami-1",` +
		`"subnet_id":"subnet-1","name":"legacy","status":"running","client_token":"tok-legacy",` +
		`"user_data_sha256":"","lease_sha256":"","tags":null,"metadata":null,"events":null,` +
		`"created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}]`
	if err := os.WriteFile(statePath, []byte(legacy), 0o600); err != nil {
		t.Fatalf("write legacy state: %v", err)
	}
	cloud := newFakeCloud(ProviderAWS)
	p := newTestProvisionerWithCloud(t, ProviderAWS, cloud, statePath)

	status, raw := doRawBytes(t, p, http.MethodGet, "/api/v1/nodes", nil)
	if status != http.StatusOK {
		t.Fatalf("node list status = %d", status)
	}
	var listed []map[string]any
	if err := json.Unmarshal(raw, &listed); err != nil || len(listed) != 1 {
		t.Fatalf("list decode: err=%v raw=%s", err, string(raw))
	}
	assertNodeCollections(t, "legacy list", listed[0])
}
