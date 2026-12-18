import { useEffect, useRef, useState } from 'react'
import study from '@/assets/slider/study.jpeg'
import session from '@/assets/slider/session.jpeg'
import project from '@/assets/slider/project.png'
import compNight from '@/assets/slider/comp-night.jpeg'

const slides = [
    { image: study, alt: '동아리방에서 함께 공부하는 COMP 구성원들', fit: 'object-cover' },
    { image: session, alt: '강의실에서 진행하는 COMP 정규 세션', fit: 'object-cover' },
    { image: project, alt: 'COMP가 제작한 사주 프로젝트 홍보 포스터', fit: 'object-contain' },
    { image: compNight, alt: '콤프인의 밤에서 함께 찍은 단체 사진', fit: 'object-cover' },
]

const ImageSlider = () => {
    const container = useRef(null)
    const [ready, setReady] = useState(() => typeof IntersectionObserver === 'undefined')
    const [current, setCurrent] = useState(0)

    useEffect(() => {
        // Native lazy-loading may still request all four slides on the first screen.
        if (!ready) {
            const observer = new IntersectionObserver(([entry]) => {
                if (entry.isIntersecting) setReady(true)
            }, { rootMargin: '600px 0px' })
            observer.observe(container.current)
            return () => observer.disconnect()
        }

        const timer = setInterval(() => {
            setCurrent(prev => (prev + 1) % slides.length)
        }, 4000)

        return () => clearInterval(timer)
    }, [ready])

  return (
    <div ref={container} className="relative w-full max-w-90 h-110 shrink-0 overflow-hidden rounded-xl">
        {ready && slides.map((slide, index) => (
            <img
                key={slide.image}
                src={slide.image}
                alt={slide.alt}
                fetchPriority={index === 0 ? 'auto' : 'low'}
                decoding="async"
                aria-hidden={index !== current}
                className={`absolute inset-0 w-full h-full ${slide.fit} transition-opacity duration-1000
                            ${index === current ? 'opacity-100' : 'opacity-0'}`}
            />
        ))}
    </div>
  )
}

export default ImageSlider
