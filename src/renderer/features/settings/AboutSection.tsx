import { author, homepage, license, productName, version } from '../../../../package.json'
import tmdbLogo from '../../assets/tmdb-logo.svg'

const LinkOut = ({ url, children }: { url: string; children?: string }) => (
  <button type="button" className="link-btn" onClick={() => void window.api.openExternal(url)}>
    {children ?? url.replace('https://', '')}
  </button>
)

/** Settings > About. The name, version, license and links come from package.json. */
const AboutSection = () => (
  <>
    <div className="about-app">{productName}</div>
    <p className="muted">Version {version}</p>
    <dl className="about-list">
      <div>
        <dt>Developer</dt>
        <dd>{author.name}</dd>
      </div>
      <div>
        <dt>Source code</dt>
        <dd>
          <LinkOut url={homepage} />
        </dd>
      </div>
      <div>
        <dt>License</dt>
        <dd>{license}</dd>
      </div>
      <div>
        <dt>Copyright</dt>
        <dd>© 2026 {author.name}</dd>
      </div>
    </dl>
    <h3 className="about-credits">Credits</h3>
    <ul className="about-list">
      <li>
        {/* TMDB asks for its logo here: unchanged, and less prominent than the app's own name. */}
        <img src={tmdbLogo} alt="TMDB" height="12" />
        <p className="small">This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
      </li>
      <li>
        <LinkOut url="https://ffmpeg.org">FFmpeg</LinkOut>
        <p className="small">Reads and writes the video files. Licensed under the GPL, version 3 or later.</p>
      </li>
    </ul>
  </>
)

export default AboutSection
