import { useState } from "react";
import { supabase } from "../lib/supabase.js";

export default function AIAssistant({ sourceText, onApply }) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  async function analyze() {
    if (!sourceText?.trim()) {
      setError("Please enter a report description first.");
      return;
    }

    setLoading(true);
    setError("");

    const { data, error: invokeError } = await supabase.functions.invoke("ai-safety-analysis", {
      body: { text: sourceText }
    });

    setLoading(false);

    if (invokeError) {
      setError(invokeError.message);
      return;
    }

    setResult(data);
  }

  return (
    <section className="ai-box">
      <div className="panel-header">
        <div>
          <h2>AI Safety Assistant</h2>
          <p>Translate, categorize and suggest initial risk</p>
        </div>
        <button type="button" onClick={analyze} disabled={loading}>
          {loading ? "Analyzing..." : "Analyze Report"}
        </button>
      </div>

      {error && <div className="error-message">{error}</div>}

      {result && (
        <div className="ai-result">
          <label>
            English translation
            <textarea value={result.english_translation || ""} readOnly rows="5" />
          </label>

          <div className="ai-grid">
            <div><span>Category</span><strong>{result.category}</strong></div>
            <div><span>Risk</span><strong>{result.risk_level}</strong></div>
          </div>

          <label>
            Recommendation
            <textarea value={result.recommendation || ""} readOnly rows="4" />
          </label>

          <button type="button" onClick={() => onApply(result)}>Apply to Report</button>
        </div>
      )}
    </section>
  );
}
