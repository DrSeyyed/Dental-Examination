<script lang="ts">
  // Preserve the existing editor for previously created and manually entered records.
  import { api, statusLabels } from '#lib/client';
  import { goto } from '$app/navigation';
  import ClinicalEditor from '#lib/components/examination/ClinicalEditor.svelte';
  import AudioPanel from '#lib/components/audio/AudioPanel.svelte';
  import EnglishConversion from './EnglishConversion.svelte';
  import {
    currentValue,
    changePath,
    changeLabel,
    changeSummary,
    proposedValue,
    type Change,
  } from '#lib/schemas/ai-extraction';
  export let data;
  const actionLabels: Record<string, string> = {
    add: 'Add',
    replace: 'Replace',
    clear: 'Clear',
    remove: 'Delete',
  };
  let row = data.exam,
    exam = structuredClone(row.data),
    transcript = '',
    consent = 'fictional',
    error = '',
    notice = '',
    busy = false,
    reviewed = false,
    proposal: any = null,
    accepted: number[] = [],
    revisions: any[] = [],
    showRevisions = false,
    tab = 'patient',
    voiceOpen = true,
    changedPaths: string[] = [];
  $: dirty = JSON.stringify(exam) !== JSON.stringify(row.data);
  function update(result: any) {
    row = result;
    exam = structuredClone(result.data);
    reviewed = false;
  }
  async function save() {
    busy = true;
    error = '';
    try {
      update(
        await api('examinations/' + row.id, 'PUT', {
          data: exam,
          version: row.version,
        }),
      );
      notice = 'Changes saved.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function extract() {
    if (dirty) {
      error = 'Save the form changes first.';
      return;
    }
    busy = true;
    error = '';
    try {
      proposal = await api(`examinations/${row.id}/extract`, 'POST', {
        transcript,
        consent,
        version: row.version,
      });
      accepted = [];
      notice = 'Proposed changes are ready. Select the changes to apply.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function apply() {
    busy = true;
    error = '';
    try {
      const selected = accepted.map((i) => proposal.changes[i] as Change);
      update(
        await api(`examinations/${row.id}/apply-changes`, 'POST', {
          proposalId: proposal.id,
          accepted,
          version: row.version,
        }),
      );
      changedPaths = selected.map(changePath);
      proposal = null;
      tab = 'review';
      notice = 'Selected changes applied. Review the form.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function finalise() {
    if (dirty) {
      error = 'Save the form changes first.';
      return;
    }
    busy = true;
    error = '';
    try {
      update(
        await api(`examinations/${row.id}/finalise`, 'POST', {
          reviewed,
          version: row.version,
        }),
      );
      notice = 'Examination finalised.';
    } catch (e: any) {
      error = e.message;
    } finally {
      busy = false;
    }
  }
  async function reopen() {
    const reason = prompt('Reason for reopening (at least 5 characters):');
    if (!reason) return;
    try {
      update(
        await api(`examinations/${row.id}/reopen`, 'POST', {
          reason,
          version: row.version,
        }),
      );
      notice = 'A new revision has been started.';
    } catch (e: any) {
      error = e.message;
    }
  }
  async function remove() {
    if (
      !confirm(
        'Permanently delete this examination, its revisions and audio recordings?',
      )
    )
      return;
    try {
      await api('examinations/' + row.id, 'DELETE', {
        confirm: true,
        version: row.version,
      });
      await goto('/dashboard');
    } catch (e: any) {
      error = e.message;
    }
  }
  async function history() {
    try {
      revisions = (await api(`examinations/${row.id}/revisions`)).revisions;
      showRevisions = !showRevisions;
    } catch (e: any) {
      error = e.message;
    }
  }
  function toggle(i: number) {
    accepted = accepted.includes(i)
      ? accepted.filter((n) => n !== i)
      : [...accepted, i];
  }
</script>

<div class="page-heading">
  <div>
    <a class="back-link" href="/dashboard">Examinations /</a>
    <h1>
      {exam.patientInformation.firstName || 'Patient'}
      {exam.patientInformation.lastName || 'New'}
    </h1>
    <p class="muted">
      File {exam.examinationInformation.fileNumber}
      <span class="status-pill {row.status}">{statusLabels[row.status]}</span>
      {dirty ? '· Unsaved changes' : '· Saved'}
    </p>
  </div>
  <div class="button-row">
    <button class="btn btn-ghost" onclick={history}>Revision history</button><a
      class="btn btn-outline"
      href={'/examinations/' + row.id + '/print'}
      onclick={(e) => {
        if (
          dirty &&
          !confirm('Unsaved changes will not appear in the printout. Continue?')
        )
          e.preventDefault();
      }}
    >
      Preview / print
    </a>
  </div>
</div>
{#if error}<div class="alert alert-error" role="alert">
    {error}<button class="btn btn-sm btn-ghost" onclick={() => (error = '')}>
      Close
    </button>
  </div>{/if}{#if notice}<div class="notice" role="status">{notice}</div>{/if}
{#if showRevisions}<section class="panel">
    <h2>Revision history</h2>
    {#each revisions as r (r.id)}<details class="revision">
        <summary>
          Version {r.revision_number} · {r.change_source} · {new Date(
            r.created_at,
          ).toLocaleString('en-GB')}
        </summary>
        <pre dir="ltr">{JSON.stringify(
            JSON.parse(r.structured_data_json),
            null,
            2,
          )}</pre>
      </details>{/each}
  </section>{/if}
{#if data.readOnly}<div class="notice">
    The owner has granted you read-only access to this record.
  </div>{/if}
<button
  class="btn btn-ghost mobile-voice-toggle"
  onclick={() => (voiceOpen = !voiceOpen)}
>
  {voiceOpen ? 'Close audio panel' : 'Recording and transcript'}
</button>
<div class="examination-layout" class:voice-hidden={!voiceOpen}>
  <div class="voice-column">
    {#if !data.readOnly}<AudioPanel
        examId={row.id}
        bind:transcript
        bind:consent
        disabled={row.status === 'finalised'}
      /><button
        class="btn btn-primary full extract-button"
        disabled={busy || !transcript.trim() || row.status === 'finalised'}
        onclick={extract}
      >
        {busy ? 'Processing…' : 'Extract and propose changes'}
      </button>{/if}{#if proposal}<section class="panel proposal-panel">
        <h2>Proposed Changes</h2>
        <p class="muted">
          Compare each proposed change with its source and the existing
          information, then select it individually.
        </p>
        <button
          class="btn btn-sm btn-outline"
          disabled={busy || !proposal.changes.length}
          onclick={() =>
            (accepted =
              accepted.length === proposal.changes.length
                ? []
                : proposal.changes.map((_: Change, i: number) => i))}
        >
          {accepted.length === proposal.changes.length
            ? 'Deselect all'
            : 'Select all changes'}
        </button>
        {#each proposal.warnings as warning (warning)}<div
            class="review-warning"
          >
            {warning}
          </div>{/each}{#each proposal.changes as change, i (i)}<div
            class="proposal-change"
          >
            <label>
              <input
                type="checkbox"
                class="checkbox checkbox-sm"
                checked={accepted.includes(i)}
                onchange={() => toggle(i)}
              /> <b>{changeLabel(change)}</b>
              <span class="status-pill pending_review">
                {actionLabels[change.action] || change.action}
              </span>
            </label>
            <blockquote>{change.evidence}</blockquote>
            <p>{change.reason}</p>
            {#if ['patient', 'date', 'age', 'examination'].includes(change.kind)}
              <b>Proposed value</b>
              {#if change.kind === 'date' && change.action !== 'clear'}
                <p>
                  Gregorian date: <bdi dir="ltr" class="whitespace-nowrap">
                    {String(proposedValue(row.data, change))}
                  </bdi>
                </p>
              {:else}<p><bdi>{changeSummary(row.data, change)}</bdi></p>{/if}
            {/if}
            <details>
              <summary>Current and proposed information</summary><b>Current</b>
              <pre dir="ltr">{JSON.stringify(
                  currentValue(exam, change),
                  null,
                  2,
                )}</pre>
              <b>Proposed</b>
              <pre dir="ltr">{JSON.stringify(
                  proposedValue(exam, change),
                  null,
                  2,
                )}</pre>
            </details>
          </div>{/each}
        <div class="button-row">
          <button
            class="btn btn-primary"
            disabled={busy || !accepted.length}
            onclick={apply}
          >
            Apply {accepted.length} selected changes
          </button><button
            class="btn btn-ghost"
            onclick={() => (proposal = null)}
          >
            Dismiss proposal
          </button>
        </div>
      </section>{/if}
  </div>
  <div class="form-column">
    {#if row.status !== 'finalised' && !data.readOnly}
      <EnglishConversion
        examId={row.id}
        {exam}
        version={row.version}
        disabled={dirty}
        bind:busy
        onapplied={update}
      />
    {/if}
    {#if changedPaths.length}<div class="ai-field-indicator">
        <b>Fields updated by AI</b>
        <div dir="ltr">{changedPaths.join(' · ')}</div>
      </div>{/if}<ClinicalEditor
      bind:data={exam}
      bind:tab
      {changedPaths}
      disabled={row.status === 'finalised' || data.readOnly}
    />
    <section class="panel finalisation-panel">
      {#if row.status === 'finalised'}<h3>This examination is finalised.</h3>
        {#if !data.readOnly}<button class="btn btn-outline" onclick={reopen}>
            Reopen for editing
          </button>{/if}{:else if !data.readOnly}<h3>Final Approval</h3>
        <label class="review-confirm">
          <input class="checkbox" type="checkbox" bind:checked={reviewed} /> I have
          reviewed and verified all clinical information, tooth numbers and warnings.
        </label><button
          class="btn btn-primary"
          disabled={!reviewed ||
            busy ||
            dirty ||
            exam.reviewWarnings.length > 0}
          onclick={finalise}
        >
          Confirm and finalise
        </button>{#if exam.reviewWarnings.length}<small class="muted">
            Resolve the warnings in Final Review and save your changes first.
          </small>{/if}{/if}
    </section>
  </div>
</div>
{#if !data.readOnly}<div class="sticky-actions">
    <button class="btn btn-ghost danger" onclick={remove} disabled={busy}>
      Delete examination
    </button>
    <div class="button-row">
      <span class="muted">
        Version {row.version}
        {dirty ? '· Unsaved changes' : ''}
      </span><button
        class="btn btn-primary"
        onclick={save}
        disabled={busy || row.status === 'finalised'}
      >
        {busy ? 'Saving…' : 'Save draft'}
      </button>
    </div>
  </div>{/if}
