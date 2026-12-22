import { useLayoutEffect, useRef } from 'react';
import type { Track } from './collection/TrackCollection';

export type Dialog =
  | { kind: 'queue'; tracks: Track[]; choose: (index: number, next: boolean) => void }
  | { kind: 'clear-history'; confirm: () => Promise<void> }
  | { kind: 'delete'; name: string; remove: () => boolean }
  | { kind: 'playlist'; adding: boolean; choices: { id: string; name: string; added: boolean }[];
      pick: (id: string) => boolean; create: (name: string) => boolean };

export function DialogView({ dialog, dismiss }: { dialog: Dialog; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    if (dialog.kind === 'delete' || dialog.kind === 'clear-history') node.querySelector<HTMLButtonElement>('[data-playlist-cancel]')?.focus();
    return () => node.close();
  }, [dialog]);
  if (dialog.kind === 'queue') return (
    <dialog ref={ref} className="queue-picker" aria-label="Add to queue" onClose={event => {
      const action = event.currentTarget.returnValue;
      if (action === 'next' || action === 'add') dialog.choose(event.currentTarget.querySelector('select')!.selectedIndex, action === 'next');
      dismiss();
    }}>
      <form method="dialog"><h2>Add to queue</h2>
        <select aria-label="Track">{dialog.tracks.map((track, index) =>
          <option key={index}>{track.title} · {track.artist}</option>)}</select>
        <button value="cancel">Cancel</button><button value="next">Play next</button><button value="add">Add</button>
      </form>
    </dialog>
  );
  return (
    <dialog ref={ref} id="playlistDialog" aria-labelledby="playlistHeading" onCancel={dismiss}
      onKeyDown={event => event.stopPropagation()}>
      {dialog.kind === 'clear-history' ? <>
        <h2 id="playlistHeading">Clear listening history?</h2>
        <p>This removes all listening history and resets every song’s play count. Your likes and playlists are kept.</p>
        <button data-confirm-clear-history onClick={() => { dismiss(); void dialog.confirm(); }}>Clear history</button>
      </> : dialog.kind === 'delete' ? <>
        <h2 id="playlistHeading">Delete “{dialog.name}”?</h2>
        <p>Your music files will stay on disk.</p>
        <button data-confirm-delete onClick={() => dialog.remove() && dismiss()}>Delete playlist</button>
      </> : <>
        <h2 id="playlistHeading">{dialog.adding ? 'Add to playlist' : 'New playlist'}</h2>
        {!!dialog.choices.length && <div className="playlist-choices">{dialog.choices.map(item =>
          <button key={item.id} data-pick-playlist={item.id} disabled={item.added}
            onClick={() => dialog.pick(item.id) && dismiss()}>{item.name}{item.added && ' · Added'}</button>)}</div>}
        <form onSubmit={event => {
          event.preventDefault();
          if (dialog.create(event.currentTarget.querySelector('input')!.value.trim())) dismiss();
        }}>
          <input id="playlistName" aria-label="Playlist name" placeholder="Playlist name" required pattern=".*\S.*" />
          <button data-create-playlist>Create{dialog.adding && ' and add'}</button>
        </form>
      </>}
      <button data-playlist-cancel onClick={dismiss}>Cancel</button>
    </dialog>
  );
}
