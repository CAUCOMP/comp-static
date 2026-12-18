import preview from '@/assets/logo/bgLogo-preview.webp?inline'
import small from '@/assets/logo/bgLogo-1280.webp'
import medium from '@/assets/logo/bgLogo-1920.webp'
import large from '@/assets/logo/bgLogo-3200.webp'
import ScrollBar from '@/components/ScrollBar'

const HeroSection = () => {
  return (
    <section
      className="relative isolate flex min-h-screen items-center bg-center bg-no-repeat"
      style={{ backgroundImage: `url(${preview})`, backgroundSize: '100% 100%' }}
    >
      <img
        alt=""
        src={medium}
        srcSet={`${small} 1280w, ${medium} 1920w, ${large} 3200w`}
        sizes="100vw"
        fetchPriority="high"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full select-none object-fill"
      />
      <div className="flex flex-col justify-center text-[clamp(1.75rem,7vw,6rem)] font-semibold p-6 md:p-[45px]">
        <div>중앙대학교</div>
        <div>웹/앱 개발동아리</div>
        <div>COMP</div>
      </div>
      <ScrollBar targetId="introduction" />
    </section>
  )
}

export default HeroSection
