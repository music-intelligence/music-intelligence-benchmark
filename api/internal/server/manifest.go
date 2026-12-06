package server

import (
	"os"
	"path/filepath"

	"gopkg.in/yaml.v3"
)

// manifestOutput is one line of mib's generation manifest
// (generation/<experiment>/manifest.yaml, local and gitignored; the deploy
// copies it to the server). Status is todo, generated, done or failed.
type manifestOutput struct {
	System       string `yaml:"system"`
	Brief        string `yaml:"brief"`
	Take         int    `yaml:"take"`
	Status       string `yaml:"status"`
	ModelVersion string `yaml:"model_version"`
	Notes        string `yaml:"notes"`
}

// readManifest returns an experiment's manifest lines; none without a manifest.
func (s *Server) readManifest(experiment string) []manifestOutput {
	if s.cfg.GenerationDir == "" {
		return nil
	}
	raw, err := os.ReadFile(filepath.Join(s.cfg.GenerationDir, experiment, "manifest.yaml"))
	if err != nil {
		return nil
	}
	var m struct {
		Outputs []manifestOutput `yaml:"outputs"`
	}
	if err := yaml.Unmarshal(raw, &m); err != nil {
		s.log.Warn("unreadable generation manifest", "experiment", experiment, "err", err)
		return nil
	}
	return m.Outputs
}

// manifestTakes returns the brief's takes that were made according to the
// manifest: done or generated as "generated", failed as "failed". Takes still
// to do are left out.
func (s *Server) manifestTakes(experiment, brief string) []take {
	out := []take{}
	for _, o := range s.readManifest(experiment) {
		if o.Brief != brief {
			continue
		}
		t := take{System: o.System, Take: o.Take, Model: o.ModelVersion, Note: o.Notes}
		switch o.Status {
		case "done", "generated":
			t.Status = "generated"
		case "failed":
			t.Status = "failed"
		default:
			continue
		}
		out = append(out, t)
	}
	return out
}
