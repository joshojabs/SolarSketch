
# SolarSketch

An open-source rooftop solar panel planning application that helps users visualise panel arrangements, assess available roof space and estimate installation capacity.

## Background

The idea behind SolarSketch came from my family's experience in Nigeria. Due to the unreliable electricity supply, my parents decided to invest in solar energy for our home.

Although the initial installation quotation seemed reasonable, the additional cost of surveying the roof and assessing the available space was unexpectedly high.

My brother, an engineering student, was able to carry out the preliminary assessment himself. At the time, I felt unable to contribute, which made me think about how I could use my software engineering skills to address a similar problem.

I did not develop the application at the time, but that experience eventually inspired SolarSketch. My aim is to create a freely accessible tool that could help people facing similar challenges.

## Features

- Interactive rooftop design and panel placement
- Configurable roof and solar panel dimensions
- Panel movement and rotation
- Overlap detection and boundary validation
- Automatic portrait and landscape layouts
- Solar capacity and roof coverage calculations
- Database-backed design storage
- JSON export

## Technology Stack

- Frontend: React, TypeScript and SVG
- Backend: Node.js and Express
- Calculation engine: Python and FastAPI
- Database: MySQL
- Testing: Vitest and pytest
- Development tools: Docker and GitHub Actions

## Project Structure

- `web/` — Frontend and graphical editor
- `api/` — Backend API and design management
- `engine/` — Geometry and layout calculations
- `db/` — Database schema
- `legacy/` — Original JavaScript prototype

## Development

SolarSketch started as a simple JavaScript and HTML5 Canvas prototype before evolving into a full-stack application.

The project follows a specification-driven, AI-assisted development approach, with an emphasis on readable code, mathematical correctness, testing and maintainability.

## Project Status

In active development. Further testing, code review and improvements are ongoing.

SolarSketch is intended for preliminary planning and does not replace professional roof surveys, structural assessments or qualified solar installation advice.

## Author

Joshua Ojabo
