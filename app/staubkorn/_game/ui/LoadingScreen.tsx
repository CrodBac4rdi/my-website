import css from './game.module.css';

export function LoadingScreen() {
  return (
    <div className={css.screen} role="status">
      <p className={`${css.big} ${css.breathe}`}>Staub wird verteilt …</p>
    </div>
  );
}
