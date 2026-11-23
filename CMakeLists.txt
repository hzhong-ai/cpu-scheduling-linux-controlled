cmake_minimum_required(VERSION 3.10)
project(CPUSchedulingLinux VERSION 1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

include_directories(include)

file(GLOB SOURCES "src/*.cpp")

add_executable(scheduler ${SOURCES})

# Also create lab4 target for compatibility
add_custom_target(lab4 ALL COMMAND ${CMAKE_COMMAND} -E copy $<TARGET_FILE:scheduler> ${CMAKE_CURRENT_BINARY_DIR}/lab4 DEPENDS scheduler)
